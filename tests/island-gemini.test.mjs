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
 for(const patch of [{confirmed:false},{currency:'coins'},{item:'10244-stale'},{price:-1},{bonus:3}])
  assert.throws(()=>buy({...cmd,...patch}),{status:400});
 assert.throws(()=>buy({...cmd,price:1}),{code:'ISLAND_QUOTE'});
 // Both hats are now valid stock. A Gemini quote cannot buy the princess hat.
 assert.throws(()=>buy({...cmd,item:'10244'}),{code:'ISLAND_QUOTE'});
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

function buyCool(read,item){
 const {summerHats,island:{server,scene}}=read();
 const {price,ticket}=summerHats.find(g=>g.id===item);
 return {action:'ant-hat',requestId:randomUUID(),item,server,scene,price,ticket,currency:'crystals',confirmed:true};
}

test('清凉系列 · 四顶同款共用商城价格、积分、持有和收据，双子座优惠独立',t=>{
 for(const [item,name,price] of [['10162','荷叶伞',199],['ice','冰冰凉',179],['10160','冰凉企鹅',199],['10161','冰凉西瓜',199]]){
  const {p,a,store,read,order,buy,claim,fund}=shelf(t);
  assert.throws(()=>buy(buyCool(read,item)),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  fund();claim();
  assert.equal(order().price,159);const cmd=buyCool(read,item);assert.equal(cmd.price,price);
  assert.deepEqual(read().summerHats.map(g=>[g.name,g.price,g.expiresAt]),[
    ['荷叶伞',199,null],['冰冰凉',179,null],['冰凉企鹅',199,null],['冰凉西瓜',199,null]]);
  assert.throws(()=>buy({...cmd,ticket:order().ticket}),{code:'ISLAND_QUOTE'});
  assert.throws(()=>buy({...cmd,price:1}),{code:'ISLAND_QUOTE'});
  const result=buy(cmd),r=result.receipt;
  assert.equal(r.payment.itemId,item);assert.equal(r.payment.crystalsSpent,price);assert.equal(r.payment.mallPointsAwarded,20);
  assert.deepEqual(p.profile().inventory.caps.at(-1),[item,name,0,'Infinity']);
  assert.deepEqual(buy(cmd).receipt,r);assert.equal(buy(cmd).replayed,true);
  assert.throws(()=>buy(buyCool(read,item)),{code:'ISLAND_OWNED'});
  assert.throws(()=>store.purchase(a,item,{currency:'crystals',price,requestId:randomUUID()}),{code:'ALREADY_OWNED'});
  assert.throws(()=>store.purchase(a,item,{currency:'crystals',price,requestId:cmd.requestId}),{code:'BOX_CRYSTAL_REQUEST_REUSED'});
  assert.equal(read().boxCrystals.balance,500-price);assert.equal(read().boxCrystals.mallPoints,20);
  assert.equal(store.updateProfile(a,{outfit:{hat:item}}).outfit.hat,item);
  p.visit('mall');assert.equal(read().summerHats,undefined);
  assert.ok(store.getSummerSale(a,p.context).items.find(i=>i.item===item).owned);
  assert.throws(()=>buy(cmd),{code:'ISLAND_ROOM'});
 }
});

test('清凉系列 · 10159 老编号、普通商城购入、跳蚤寄售和一盒币秒杀都不能在白蚁窝重购',t=>{
 const {p,a,store,db,read,fund,buy,tick,now}=shelf(t);
 const old=p.profile();old.inventory.caps.push(['10159','冰冰凉',0,'Infinity']);
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(old),a);fund();
 assert.ok(read().summerHats.find(h=>h.id==='ice').owned);
 assert.throws(()=>buy(buyCool(read,'ice')),{code:'ISLAND_OWNED'});
 assert.throws(()=>buy({...buyCool(read,'ice'),item:'10159'}),{status:400});
 store.purchase(a,'10161',{currency:'crystals',price:199,requestId:randomUUID()});
 assert.throws(()=>buy(buyCool(read,'10161')),{code:'ISLAND_OWNED'});
 store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
 const trade=body=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...body});
 const {stall}=trade({action:'rent',slot:1});
 trade({action:'list',stallId:stall.stallId,category:'caps',itemId:'10161',quantity:1,unitPrice:20});
 p.visit('termitarium');assert.ok(read().summerHats.find(h=>h.id==='10161').listed);
 assert.throws(()=>buy(buyCool(read,'10161')),{code:'ISLAND_OWNED'});
 p.visit('mall');tick(Date.parse('2012-08-06T08:03:00Z')-now());
 const sale=store.getSummerSale(a,p.context),lot=sale.items[sale.index];assert.equal(lot.item,'10162');
 store.buySummerSale(a,{confirmed:true,server:1,slot:lot.slot,item:lot.item,requestId:randomUUID()},p.context);
 p.visit('termitarium');assert.throws(()=>buy(buyCool(read,'10162')),{code:'ISLAND_OWNED'});
 assert.equal(read().boxCrystals.balance,301);assert.equal(read().boxCrystals.mallPoints,20);
});

test('清凉系列 · 一笔确认只认原款、原站和当前钱包，写入失败整笔回滚',t=>{
 const {p,read,fund,buy,db}=shelf(t);fund();
 const first=buyCool(read,'10162'),other=buyCool(read,'10160'),before=read().boxCrystals;
 assert.throws(()=>buy({...first,item:'10160'}),{code:'ISLAND_QUOTE'});
 p.visit('termitarium',2);assert.throws(()=>buy(first),{code:'ISLAND_ROOM'});p.visit('termitarium');
 db.exec("CREATE TRIGGER ant_stop BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'later'); END;");
 assert.throws(()=>buy(first),/later/);db.exec('DROP TRIGGER ant_stop');
 assert.deepEqual(read().boxCrystals,before);assert.deepEqual(p.profile().inventory.caps,[]);
 const result=buy(first);assert.equal(result.boxCrystals.balance,301);
 assert.throws(()=>buy(other),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...other,requestId:first.requestId}),{code:'ISLAND_CONFLICT'});
 buy(buyCool(read,'10160'));
 assert.equal(buy(first).boxCrystals.balance,102);assert.equal(read().boxCrystals.mallPoints,40);
 assert.equal(p.profile().inventory.caps.length,2);
});

test('白蚁窝 · 清凉货架、星座和弹药切换，掉线核对同一张购物收据，拒绝错款错价',async t=>{
 const x=shelf(t),{p,fund}=x;fund();
 const call=await activityApi(t,x),first=await call(p,'island');
 const open=async()=>{
  const ui=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
  await ui.reply(structuredClone(first));
  ui.btn('清凉系列').click();ui.btn('星座盒帽').click();ui.btn('返回蚂蚁商城').click();
  ui.btn('巨蚊兽弹药').click();ui.btn('返回蚂蚁商城').click();ui.btn('清凉系列').click();return ui;
 };
 const ui=await open();ui.btn('购买荷叶伞').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn('购买冰凉企鹅').click();ui.btn('确定').click();
 const cmd=ui.requests.at(-1).body;assert.equal(cmd.item,'10160');
 const paid=await call(p,'island/action',cmd);assert.equal(paid.status,200);assert.equal(paid.boxCrystals.balance,301);
 ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,cmd);await ui.reply(await call(p,'island/action',cmd));
 assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/原收据/);
 ui.btn('试戴冰凉企鹅').click();assert.equal(ui.messages.at(-1).destination,'10160');
 for(const patch of [d=>d.receipt.payment.itemId='10162',d=>d.summerHats[2].price=1,d=>d.summerHats.pop(),d=>d.summerHats[2].owned=false]){
  const bad=await open();bad.btn('购买冰凉企鹅').click();bad.btn('确定').click();
  const reply=structuredClone(paid);reply.receipt.requestId=reply.receipt.payment.requestId=bad.requests.at(-1).body.requestId;
  patch(reply);await bad.reply(reply);assert.equal(bad.adopted.length,0);
  assert.match(bad.byId('hint').textContent,/收据没有核对/);
 }
});

function princeOrder(x){
 const {prince:{id,price,ticket},island:{scene,server}}=x.read();
 return {action:'ant-hat',item:id,price,ticket,scene,server,currency:'crystals',confirmed:true,requestId:randomUUID()};
}

test('酷酷王子 · 北京时间六月二十一至二十七日九折，两端跨日的旧订单都要重新确认',t=>{
 for(const year of [2012,2027]){
  const x=shelf(t),{fund,read,buy,tick,now,order}=x;
  const start=Date.UTC(year,5,20,16),end=Date.UTC(year,5,27,16);
  tick(start-now()-1);fund();const before=princeOrder(x);
  assert.equal(before.price,199);assert.equal(read().prince.expiresAt,null);
  tick();const sale=princeOrder(x);
  assert.equal(sale.price,179);assert.equal(read().prince.expiresAt,end);
  assert.equal(read().gemini.price,199);assert.equal(read().summerHats[0].price,199);
  assert.throws(()=>buy(before),{code:'ISLAND_QUOTE'});
  assert.throws(()=>buy({...order(),item:sale.item}),{code:'ISLAND_QUOTE'});
  assert.throws(()=>buy({...sale,price:159}),{code:'ISLAND_QUOTE'});
  tick(end-now()-1);
  assert.equal(princeOrder(x).ticket,sale.ticket);
  tick();assert.equal(read().prince.expiresAt,null);
  assert.throws(()=>buy(sale),{code:'ISLAND_QUOTE'});
  assert.equal(read().prince.owned,false);assert.equal(read().boxCrystals.balance,500);
  const full=buy(princeOrder(x));assert.equal(full.receipt.payment.crystalsSpent,199);
  assert.equal(full.boxCrystals.balance,301);assert.equal(full.boxCrystals.mallPoints,20);
 }
});

test('酷酷王子 · 普通与密使同价，寄售、普通商城、旧收据和跨年重试共用一顶',t=>{
 for(const trial of [true,false]){
  const x=shelf(t),{read,buy,p,a,store,tick,now,fund,claim}=x;
  tick(Date.parse('2027-06-27T15:58:00Z')-now());if(trial)claim();
  assert.equal(read().gemini.price,trial?159:199);
  assert.throws(()=>buy(princeOrder(x)),{code:'BOX_CRYSTAL_INSUFFICIENT'});
  fund();const cmd=princeOrder(x);assert.equal(cmd.price,179);
  const first=buy(cmd);assert.equal(first.boxCrystals.balance,321);
  assert.equal(first.boxCrystals.mallPoints,20);
  assert.equal(first.prince.owned,true);assert.deepEqual(p.profile().inventory.caps.at(-1),['10245','酷酷王子',0,'Infinity']);
  const ordinary=()=>store.purchase(a,'10245',{price:199,currency:'crystals',requestId:randomUUID()});
  assert.throws(ordinary,{code:'ALREADY_OWNED'});
  tick(120000);
  const repeat=buy(cmd);assert.equal(repeat.replayed,true);
  assert.deepEqual(repeat.receipt,first.receipt);assert.equal(repeat.prince.price,199);
  assert.deepEqual(read().boxCrystals,first.boxCrystals);
  assert.throws(()=>buy(princeOrder(x)),{code:'ISLAND_OWNED'});
  tick(10*3600000);
  store.savePosition(a,{scene:'shichang01',server:1,visitOwner:a});
  const market=fields=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...fields});
  const {stall}=market({action:'rent',slot:1});
  market({action:'list',stallId:stall.stallId,category:'caps',itemId:'10245',quantity:1,unitPrice:20});
  p.visit('termitarium');assert.equal(read().prince.listed,true);assert.throws(()=>buy(princeOrder(x)),{code:'ISLAND_OWNED'});
  tick(Date.parse('2028-06-25T08:00:00Z')-now());assert.equal(princeOrder(x).price,179);
  assert.deepEqual(buy(cmd).receipt,first.receipt);assert.deepEqual(read().boxCrystals,first.boxCrystals);
  p.visit('farm');assert.equal(read().prince,undefined);
 }
});

test('酷酷王子 · 玩家可去自家农场，不必购物，跨日回查原账单不套用新价',async t=>{
 const x=shelf(t),{p,tick,now,fund}=x;tick(Date.parse('2027-06-27T15:59:59Z')-now());fund();
 const active={context:x.store.createSession(p.account)};
 x.actors.get(p.account).sessionId=active.context.sessionId;
 const call=await activityApi(t,x),first=await call(active,'island');assert.equal(first.status,200);
 const open=async()=>{
  const ui=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
  await ui.reply(structuredClone(first));ui.btn('酷酷王子九折').click();return ui;
 };
 const view=await open();view.btn('去农场找王子').click();assert.equal(view.requests.length,1);
 assert.equal(view.messages.at(-1).destination,'seeds');assert.equal(view.messages.at(-1).rule,'ant-prince');
 const ui=await open();ui.btn('购买酷酷王子').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn('购买酷酷王子').click();ui.btn('确定').click();
 const cmd=ui.requests.at(-1).body;assert.equal(cmd.item,'10245');assert.equal(cmd.price,179);
 const paid=await call(active,'island/action',cmd);assert.equal(paid.status,200);assert.equal(paid.boxCrystals.balance,321);
 ui.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));tick(1000);
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,cmd);
 await ui.reply(await call(active,'island/action',cmd));assert.equal(ui.adopted.length,1);
 assert.match(ui.byId('hint').textContent,/原收据.*321/);ui.btn('去背包试戴').click();
 assert.equal(ui.messages.at(-1).destination,'10245');
 for(const patch of [d=>d.receipt.expiresAt=null,d=>d.prince.expiresAt++,d=>d.prince.price=159,d=>d.receipt.payment.itemId='10243']){
  const bad=await open();bad.btn('购买酷酷王子').click();bad.btn('确定').click();
  const reply=structuredClone(paid);reply.receipt.requestId=reply.receipt.payment.requestId=bad.requests.at(-1).body.requestId;
  patch(reply);await bad.reply(reply);assert.equal(bad.adopted.length,0);
  assert.match(bad.byId('hint').textContent,/收据没有核对/);
 }
});
