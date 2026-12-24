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

const januaryOrder=(x,i)=>{
 const {ticket,winter}=x.read().sale,{id:itemId,price}=winter.goods[i];
 return {action:'buy',confirmed:true,requestId:randomUUID(),currency:'crystals',price,itemId,ticket};
};

test('两周年七折 · 背景、吊灯和两顶盒帽分别入库，原活动与积分互不串单',t=>{
 const x=shop(t),{p,store,a,tick,now,db,buy,read,records}=x;
 x.claim();x.fund();
 const start=read(),bills=[];
 assert.equal(start.sale.enrolled,false);
 assert.deepEqual(start.sale.winter.goods.map(r=>[r.id,r.name,r.listPrice,r.price,r.points]),[
  ['local-ice','冰冰凉世界',179,125,0],['14379','雪人吊灯',79,55,0],
  ['10356','雪儿公主',99,69,10],['10358','摩羯座',199,139,20]]);
 let points=start.boxCrystals.mallPoints,balance=400;
 for(const i of [0,1,2,3]){
  const q=januaryOrder(x,i),r=buy(q);
  assert.equal(r.replayed,false);assert.equal(r.receipt.held,1);
  assert.equal(r.boxCrystals.balance,balance-=q.price);
  assert.equal(r.boxCrystals.mallPoints,points+=start.sale.winter.goods[i].points);
  assert.equal(r.sale.winter.goods[i].stock,1);assert.equal(r.sale.winter.last.id,q.itemId);
  assert.equal(r.sale.last,null);assert.deepEqual(r.sale.goods,start.sale.goods);
  bills.push([q,r.receipt]);
 }
 assert.equal(records(),4);assert.equal(balance,12);assert.equal(points,30);
 assert.deepEqual(p.profile().inventory.furniture.at(-1),['14379','雪人吊灯',0,'Infinity']);
 assert.deepEqual(p.profile().inventory.caps.slice(-2).map(c=>c[0]),['10356','10358']);
 assert.deepEqual(p.profile().outfit,start.profile.outfit);
 const copies=()=>store.getHome(a).home.themeInventory.filter(c=>c.themeId==='local-ice');
 const [ice]=copies();
 assert.equal(ice.gift,undefined);assert.equal(ice.room,null);assert.equal(ice.status,'owned');
 assert.equal(ice.expiresAt,now()+30*86400000);assert.equal(ice.expiresAt,bills[0][1].themeExpiresAt);
 assert.equal(db.prepare('SELECT cost FROM home_theme_purchases WHERE id=?').get(bills[0][1].id).cost,125);
 assert.equal(db.prepare('SELECT count(*) n FROM home_theme_awards WHERE account=?').get(a).n,0);
 store.homeAction(a,{action:'equipTheme',instanceId:ice.id,room:'mushroom1'});
 assert.equal(store.getHome(a).home.activeThemes.mushroom1.id,ice.id);
 tick(30*86400000);
 assert.equal(read().sale.expiresAt,null);assert.equal(copies()[0].status,'expired');
 assert.equal(store.getHome(a).home.activeThemes.mushroom1,null);
 const after=read();assert.deepEqual(after.sale.winter.goods.map(g=>g.stock),[0,1,1,1]);
 for(const [order,receipt] of bills){
  const r=buy(order);
  assert.equal(r.replayed,true);assert.deepEqual(r.receipt,receipt);assert.deepEqual(r.sale,after.sale);
 }
 assert.deepEqual(read(),after);assert.equal(records(),4);
});

test('两周年七折 · 体验时效、同站台与余额复核，错误报价和重复盒帽都不收费',async t=>{
 const x=shop(t),{p,buy,db,read,records}=x,call=await activityApi(t,x);
 x.fund(500);
 const unpaid=januaryOrder(x,2);
 assert.throws(()=>buy(unpaid),{code:'SALE_EXPIRED'});
 x.claim();
 assert.throws(()=>buy(unpaid),{code:'SALE_STALE'});
 const q=januaryOrder(x,2),post=order=>call(p,'envoy-sale/action',order);
 for(const bad of [{price:1},{currency:'coins'},{confirmed:false},{itemId:'ice'},{realPrice:99},{duration:365},{points:100}])
  assert.ok((await post({...q,...bad})).status>=400);
 assert.equal(records(),0);
 const alternate=x.order(1);
 const [first,second]=await Promise.all([post(q),post(q)]);
 assert.deepEqual([first.status,second.status],[200,200]);
 assert.equal(Number(first.replayed)+Number(second.replayed),1);
 assert.deepEqual(first.receipt,second.receipt);
 assert.equal(read().boxCrystals.balance,431);assert.equal(read().boxCrystals.mallPoints,10);
 assert.throws(()=>buy(januaryOrder(x,2)),{code:'SALE_OWNED'});
 assert.throws(()=>buy(alternate),{code:'SALE_STALE'});
 const ordinary=buy(x.order(1));
 assert.equal(ordinary.sale.last.id,alternate.itemId);assert.equal(ordinary.sale.winter.last.id,q.itemId);
 const before=read();
 assert.throws(()=>buy({...q,price:99}),{code:'SALE_CONFLICT'});
 assert.throws(()=>buy({...q,itemId:'10358'}));
 assert.deepEqual(read(),before);
 const next=januaryOrder(x,0);
 p.visit('4',20);assert.throws(()=>buy(next),{code:'SALE_STALE'});
 p.visit('1');assert.throws(()=>buy(next),{code:'SALE_PLACE'});
 p.visit('4');
 assert.equal(records(),2);assert.equal(db.prepare('PRAGMA foreign_key_check').get(),undefined);
});

test('两周年七折 · 入账失败回滚家装、盒帽、商城积分、任务和钱包',t=>{
 const x=shop(t),{db,read,buy,records}=x;
 x.claim();x.fund();
 const before=read(),snapshot=()=>['home_theme_purchases','home_theme_inventory','mall_point_awards','mission_receipts'].map(table=>
  db.prepare('SELECT COUNT(*) n FROM '+table).get().n);
 const rows=snapshot();
 db.exec("CREATE TRIGGER reject_winter BEFORE INSERT ON box_crystal_shop_receipts BEGIN SELECT RAISE(ABORT,'cancel anniversary');END;");
 for(let i=0;i<4;i++){
  assert.throws(()=>buy(januaryOrder(x,i)),/cancel anniversary/);
  assert.deepEqual(read(),before);assert.equal(records(),0);assert.deepEqual(snapshot(),rows);
 }
 db.exec('DROP TRIGGER reject_winter');
 assert.equal(buy(januaryOrder(x,1)).sale.winter.goods[1].stock,1);
});

test('两周年七折 · 原价商城、家装、密使三处不能借用同一单号，托管帽子不可重复购买',t=>{
 const x=shop(t),{db,store,a,buy,p,read,records}=x;
 x.claim();x.fund(1000);
 const fullTheme=requestId=>store.homeAction(a,{action:'buyTheme',itemId:'local-ice',currency:'crystals',price:179,requestId});
 const fullHat=requestId=>store.purchase(a,'10356',{currency:'crystals',price:99,requestId});
 const q=januaryOrder(x,0);buy(q);
 assert.throws(()=>fullTheme(q.requestId),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 const other=randomUUID();fullTheme(other);
 assert.throws(()=>buy({...januaryOrder(x,0),requestId:other}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 const hat=januaryOrder(x,2);buy(hat);
 assert.throws(()=>fullHat(hat.requestId),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 assert.throws(()=>fullHat(randomUUID()),{code:'ALREADY_OWNED'});
 assert.equal(read().sale.winter.goods[0].stock,2);
 assert.equal(read().sale.winter.last.price,69);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',3000) WHERE account=?").run(a);
 store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
 const trade=body=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...body});
 const {stall}=trade({action:'rent',slot:1});
 trade({action:'list',stallId:stall.stallId,category:'caps',itemId:hat.itemId,quantity:1,unitPrice:20});
 p.visit('4');
 assert.equal(read().sale.winter.goods[2].listed,true);
 assert.equal(read().sale.winter.goods[2].stock,0);
 const before=read();
 assert.throws(()=>buy(januaryOrder(x,2)),{code:'SALE_LISTED'});
 assert.equal(buy(hat).replayed,true);
 assert.equal(records(),3);assert.deepEqual(read(),before);
});

test('两周年七折 · 冰雪墙面与冠军赠品共用家装容量，过期释放，灯具仓满不扣款',t=>{
 const x=shop(t),{db,a,buy,read,records,now,tick,store}=x;
 x.claim();x.fund();
 const giftId=randomUUID();
 db.prepare("INSERT INTO home_theme_awards VALUES(?,?, 'local-ice',?,?,NULL)").run(giftId,a,now(),now()+3000);
 const stale=januaryOrder(x,0);assert.equal(read().sale.winter.goods[0].stock,1);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',50000) WHERE account=?").run(a);
 store.homeAction(a,{action:'buyTheme',quantity:31,itemId:'local-summer-starry',requestId:randomUUID()});
 const full=read();
 assert.throws(()=>buy(stale),{code:'HOME_THEME_CAPACITY'});assert.deepEqual(read(),full);
 tick(3000);assert.equal(read().sale.winter.goods[0].stock,0);
 assert.throws(()=>buy(stale),{code:'SALE_STALE'});
 const paid=buy(januaryOrder(x,0));
 assert.equal(paid.sale.winter.goods[0].stock,1);
 const copies=store.getHome(a).home.themeInventory.filter(t=>t.themeId==='local-ice');
 assert.equal(copies.length,2);assert.equal(copies.find(t=>t.id===giftId).status,'expired');
 assert.equal(copies.find(t=>!t.gift).status,'owned');
 const lamps=Array.from({length:200},()=>['14379','雪人吊灯',0,'Infinity']);
 db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.furniture',json(?)) WHERE account=?").run(JSON.stringify(lamps),a);
 const stocked=read();
 assert.throws(()=>buy(januaryOrder(x,1)),{code:'SALE_FURNITURE'});
 assert.equal(records(),1);assert.deepEqual(read(),stocked);
});

test('两周年七折 · 切换货架不串收据，掉线只核一笔，已购盒帽进入本人的背包',async t=>{
 const x=shop(t),{p,read,buy,records}=x;
 x.fund();const ui=counter('envoy-sale','4','',{},p.profile());
 await ui.reply(read());ui.btn('两周年七折').click();
 assert.equal(ui.btn('69 盒晶购买').disabled,true);
 x.claim();ui.btn('刷新').click();await ui.reply(read());
 const buyButton=ui.btn('69 盒晶购买');
 buyButton.click();ui.btn('再想想').click();buyButton.click();assert.equal(ui.requests.length,2);
 ui.btn('69 盒晶购买').click();const confirm=ui.btn('确定');confirm.click();confirm.click();
 assert.equal(ui.requests.length,3);const req=ui.requests.at(-1).body;
 assert.equal(buy(req).receipt.mallPointsAwarded,10);
 ui.pending.shift().reject(Error('连接中断'));await new Promise(resolve=>setImmediate(resolve));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
 await ui.reply(buy(req));assert.equal(records(),1);
 assert.equal(ui.adopted.length,1);assert.equal(ui.adopted[0].inventory.caps.at(-1)[0],'10356');
 assert.match(ui.byId('hint').textContent,/商城积分 10.*\n已核对原收据.*雪儿公主/);
 ui.btn('十一月八折').click();assert.doesNotMatch(ui.byId('hint').textContent,/雪儿公主/);
 ui.btn('两周年七折').click();ui.btn('去戴雪儿公主').click();
 assert.equal(ui.messages[0].destination,'10356');assert.equal(ui.messages[0].target.scene,'4');
});

test('两周年七折 · 盒帽、金额、折扣、期限、积分、上笔凭证互相矛盾时不采纳',async t=>{
 const x=shop(t);x.claim();x.fund();
 for(const [i,checks] of [[0,[r=>r.receipt.themeExpiresAt++,r=>r.receipt.createdAt++,r=>r.sale.winter.goods[0].stock--]],
  [1,[r=>r.profile.inventory.furniture.pop(),r=>r.sale.winter.goods[1].price++,r=>r.sale.winter.last.price++]],
  [2,[r=>r.profile.inventory.caps.pop(),r=>r.boxCrystals.mallPoints++,r=>r.receipt.mallPointsAwarded++,
   r=>r.sale.winter.goods[2].points++,r=>r.sale.winter.last=null,r=>r.sale.winter.goods[2].listed=null,
   r=>r.receipt.held++,r=>r.sale.winter.goods.reverse(),r=>r.sale.last=r.sale.winter.last]]]){
  const prev=x.read(),order=januaryOrder(x,i),result=x.buy(order);
  for(const change of checks){
   const ui=counter('envoy-sale','4','',{},structuredClone(prev.profile));
   await ui.reply(structuredClone(prev));ui.btn('两周年七折').click();
   ui.btn(order.price+' 盒晶购买').click();ui.btn('确定').click();
   const bad=structuredClone(result);bad.receipt.requestId=ui.requests.at(-1).body.requestId;
   change(bad);await ui.reply(bad);
   assert.equal(ui.adopted.length,0);assert.match(ui.byId('hint').textContent,/收据没有核对/);
  }
 }
});

function gratitudeShop(t,options){
 const x=shop(t,options);
 function quote(index){
  const {ticket,gratitude:{goods}}=x.read().sale,{id:itemId,price}=goods[index];
  return {action:'buy',confirmed:true,requestId:randomUUID(),currency:'crystals',itemId,price,ticket};
 }
 return {...x,quote};
}

test('感恩月八折 · 与十一月共用经验卡次数，三种活动独立核账，双倍、三倍和两种精力道具能实际使用',t=>{
 const {p,a,store,read,enroll,claim,fund,order,quote,buy,records,tick}=gratitudeShop(t);
 enroll();claim();fund(166);
 const before=read(),k=()=>store.getKunta(a).kunta;
 assert.deepEqual(before.sale.gratitude.goods.map(g=>[g.itemId,g.name,g.listPrice,g.price,g.stock]),[
  ['60000003','10次双倍经验卡',50,40,0],['60000012','10次三倍掉落卡',80,64,0],
  ['60040010','金银花',18,14,0],['60040005','人参叶',10,8,0]]);
 const nov=buy(order(2));
 assert.equal(nov.sale.gratitude.goods[0].stock,10);assert.equal(nov.sale.gratitude.last,null);
 const buys=[];
 for(const i of [0,1,2,3]){
  const body=quote(i),r=buy(body);
  assert.equal(r.replayed,false);assert.equal(r.receipt.held,[20,10,1,1][i]);
  assert.equal(r.sale.gratitude.goods[i].stock,r.receipt.held);
  assert.equal(r.sale.goods[2].stock,20);assert.deepEqual(r.sale.last,nov.sale.last);
  assert.equal(r.sale.winter.last,null);assert.equal(r.sale.gratitude.last.id,body.itemId);
  assert.equal(r.sale.gratitude.last.revision,r.boxCrystals.revision);
  assert.equal(r.kuntaUpdated?.revision,i<2?k().revision:undefined);
  buys.push([body,r.receipt]);
 }
 const paid=read();assert.equal(paid.boxCrystals.balance,0);
 assert.equal(paid.boxCrystals.mallPoints,before.boxCrystals.mallPoints);assert.equal(records(),5);
 assert.equal(k().supplies.active,null);assert.equal(k().secretOrders,0);
 assert.deepEqual(paid.profile.inventory.items.slice(-2),[['金银花','60040010',3],['人参叶','60040005',3]]);
 const act=(action,data={})=>store.kuntaAction(a,{action,requestId:randomUUID(),
   ...(action==='towerTurn'?{}:{expectedRevision:k().revision}),...data},p.context);
 const change=itemId=>act('switchCard',{scene:'4',server:1,itemId});
 change('60000003');assert.equal(k().supplies.active.left,20);
 change('60000012');assert.equal(k().supplies.active.left,10);
 p.visit('tower1F');let b=act('startTower',{targetId:1001}).kunta.tower;
 while(b.status==='active'){
  tick(401);b=act('towerTurn',{battleId:b.id,targetId:b.target.targetId,turn:b.turn,move:'attack'}).kunta.tower;
 }
 assert.equal(b.receipt.bandsAdded,6);assert.equal(b.receipt.cardUsed.left,9);
 assert.equal(k().supplies.stock['60000003'],20);
 p.visit('meditationRoom');
 for(const [itemId,n] of [['60040010',35],['60040005',20]]){
  const energy=k().dojo.energy;
  assert.equal(act('useTonic',{itemId}).trainingReceipt.energyAdded,n);
  assert.equal(k().dojo.energy,energy+n);
 }
 p.visit('4');tick(4*86400000);
 const end=read();assert.equal(end.sale.expiresAt,null);
 assert.deepEqual(end.sale.gratitude.goods.map(g=>g.stock),[20,9,0,0]);
 for(const [body,receipt] of buys){
  const r=buy(body);assert.equal(r.replayed,true);
  assert.deepEqual(r.receipt,receipt);assert.deepEqual(r.sale,end.sale);
 }
 assert.deepEqual(read(),end);assert.equal(records(),5);
});

test('感恩月八折 · 满卡不扣，金银花和人参叶在结算中断时完整回滚，资格、确认和上架月份都要匹配',t=>{
 const {a,db,read,enroll,claim,fund,quote,order,buy,records}=gratitudeShop(t);
 fund();assert.throws(()=>buy(quote(2)),{code:'SALE_EXPIRED'});
 claim();
 for(const i of [0,1])assert.throws(()=>buy(quote(i)),{code:'SALE_ENROLL'});
 const old=quote(3);enroll();assert.throws(()=>buy(old),{code:'SALE_STALE'});
 const cmd=quote(1);
 for(const patch of [{itemId:'60000012'},{itemId:'envoy-dec-unknown'},{quantity:10},{confirmed:false},{cost:0}])
  assert.throws(()=>buy({...cmd,...patch}),{code:'SALE_FIELDS'});
 assert.throws(()=>buy({...cmd,price:40}),{code:'BOX_CRYSTAL_SHOP_PRICE_CHANGED'});
 for(const [table,index] of [['kunta_state',1],['users',2],['users',3]]){
  const before=read();
  db.exec("CREATE TRIGGER full BEFORE UPDATE ON "+table+" BEGIN SELECT RAISE(ABORT,'full'); END");
  assert.throws(()=>buy(quote(index)),/full/);
  db.exec("DROP TRIGGER full");
  assert.deepEqual(read(),before);assert.equal(records(),0);
 }
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.cardStock',json_object('60000012',91,'60000003',90)) WHERE account=?").run(a);
 const full=read();assert.throws(()=>buy(quote(1)),{code:'KUNTA_SUPPLY_LIMIT'});
 assert.deepEqual(read(),full);assert.equal(records(),0);
 const first=quote(0);buy(first);
 assert.equal(read().sale.goods[2].stock,100);
 for(const body of [order(2),quote(0)])assert.throws(()=>buy(body),{code:'KUNTA_SUPPLY_LIMIT'});
 assert.throws(()=>buy({...order(2),requestId:first.requestId}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
 assert.equal(records(),1);assert.equal(read().boxCrystals.balance,360);
});

test('感恩月八折 · 确认、切页、双击和断线重查，战斗卡转补给站，金银花和人参叶转行囊',async t=>{
 const x=gratitudeShop(t),{a,p,read,claim,fund,enroll,records,store}=x;
 claim();fund();
 const visitor=counter('envoy-sale','4','',{},p.profile());
 await visitor.reply(read());visitor.btn('感恩月八折').click();
 assert.equal(visitor.btn('40 盒晶购买').disabled,true);assert.equal(visitor.btn('64 盒晶购买').disabled,true);
 assert.equal(visitor.btn('14 盒晶购买').disabled,false);
 visitor.btn('去密道').click();assert.equal(visitor.messages[0].destination,'midao');
 enroll();const call=await activityApi(t,x),post=b=>call(p,'envoy-sale/action',b);
 for(const [index,price] of [40,64,14,8].entries()){
  const ui=counter('envoy-sale','4','',{},p.profile()),label=price+' 盒晶购买';
  await ui.reply(await call(p,'envoy-sale'));ui.btn('感恩月八折').click();
  const old=ui.btn(label);ui.btn('两周年七折').click();old.click();assert.equal(ui.btn('确定'),undefined);
  ui.btn('感恩月八折').click();ui.btn(label).click();ui.btn('再想想').click();
  assert.equal(ui.requests.length,1);ui.btn(label).click();
  const yes=ui.btn('确定');yes.click();yes.click();assert.equal(ui.requests.length,2);
  const req=ui.requests.at(-1).body;assert.equal(req.itemId,read().sale.gratitude.goods[index].id);
  const [u,v]=await Promise.all([post(req),post(req)]);
  assert.deepEqual([u.replayed,v.replayed].sort(),[false,true]);assert.deepEqual(u.receipt,v.receipt);
  ui.pending.shift().reject(Error('连接中断'));await new Promise(r=>setImmediate(r));
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,req);
  await ui.reply(await post(req));assert.equal(records(),index+1);
  assert.equal(ui.adopted.length,Number(index>1));
  assert.match(ui.byId('hint').textContent,/已核对原收据/);
  ui.btn('十一月八折').click();assert.doesNotMatch(ui.byId('hint').textContent,/已核对原收据|购买成功/);
  ui.btn('感恩月八折').click();ui.btn(index<2?'隐卫背包':'道场行囊').click();
  assert.equal(ui.messages[0].destination,index<2?'card':'pack');
 }
 assert.equal(store.getKunta(a).kunta.supplies.active,null);
 assert.equal(read().boxCrystals.balance,274);
});

test('感恩月八折 · 核对两期共用次数及药品入包来源，报价、最近一笔、持有数不符时不显示成功',async t=>{
 const {p,claim,fund,enroll,read,buy}=gratitudeShop(t);
 enroll();claim();fund();
 for(const change of [v=>v.sale.gratitude.goods[1].stock=101,v=>v.sale.gratitude.goods[0].stock++,
  v=>v.sale.gratitude.goods[2].price++,v=>v.sale.gratitude.goods[2].listPrice++,
  v=>v.sale.gratitude.last.id='envoy-nov-card',v=>v.sale.gratitude.goods.reverse(),
  v=>v.sale.gratitude.goods[2].stock++,v=>v.receipt.held++,v=>v.profile.inventory.items.pop(),
  v=>v.profile.inventory.items.at(-1)[0]='山药',v=>v.profile.inventory.items.at(-1)[2]=2]){
  const ui=counter('envoy-sale','4','',{},p.profile());
  await ui.reply(read());ui.btn('感恩月八折').click();ui.btn('14 盒晶购买').click();ui.btn('确定').click();
  const body=ui.requests.at(-1).body,reply=buy(body);change(reply);await ui.reply(reply);
  assert.equal(ui.adopted.length,0);assert.doesNotMatch(ui.byId('hint').textContent,/购买成功/);
  ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
  await ui.reply(buy(body));assert.equal(ui.adopted.length,1);
 }
});
