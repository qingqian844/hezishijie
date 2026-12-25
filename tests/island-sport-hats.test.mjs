import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

function fixture(t,options={}){
 const x=sceneActivity(t,options),p=x.player('五顶小帽','termitarium'),a=p.account;
 const read=()=>x.store.getIsland(a,p.context);
 const order=item=>{
  const {island:{scene,server},sportsHats}=read();
  const {price,currency,ticket}=sportsHats.find(g=>g.id===item);
  return {action:'ant-hat',requestId:randomUUID(),item,price,currency,ticket,server,scene,confirmed:true};
 };
 const buy=b=>x.store.islandAction(a,b,p.context);
 return {...x,p,a,read,order,buy};
}

test('运动帽五款原编号，按本机盒币取八折整价，不给盒晶、积分或比赛道具',t=>{
 const {read,order,buy,p,db}=fixture(t),before=read();
 assert.deepEqual(before.sportsHats.map(g=>[g.id,g.name,g.listPrice,g.price,g.points]),[
  ['10211','糖果沙包',140,112,0],['10056','橄榄先锋',500,400,0],['10013','南包王',600,480,0],
  ['10006','跑跑摩托',400,320,0],['10149','帅气小贝',249,199,0]
 ]);
 const paid=[];
 for(const g of before.sportsHats){
  const b=order(g.id),balance=p.profile().coins,done=buy(b);
  assert.equal(done.receipt.payment.coinsSpent,g.price);assert.equal(done.receipt.coins,-g.price);
  assert.equal(done.profile.coins,balance-g.price);assert.equal(done.receipt.payment.balanceBefore,balance);
  assert.deepEqual(done.profile.inventory.caps.at(-1),[g.id,g.name,0,'Infinity']);
  paid.push({b,receipt:done.receipt});
  assert.throws(()=>buy(order(g.id)),{code:'ISLAND_OWNED'});
 }
 for(const {b,receipt} of paid){
  const replay=buy(b);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,receipt);
 }
 const after=read();assert.ok(after.sportsHats.every(g=>g.owned&&!g.listed));
 assert.deepEqual(after.boxCrystals,before.boxCrystals);assert.equal(p.profile().coins,1489);
 assert.deepEqual(after.profile.inventory.items,before.profile.inventory.items);
 assert.deepEqual(after.summerHats,before.summerHats);
 assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,5);
 assert.equal(db.prepare('SELECT count(*) n FROM box_crystal_shop_receipts').get().n,0);
 p.visit('mall');assert.equal(read().sportsHats,undefined);
 assert.throws(()=>buy(paid[0].b),{status:409});
});

test('运动八折 · 站台、币种、票据和余额需一致，寄售保留名额，收据写失败整笔撤回',t=>{
 let stop=false;const {p,read,order,buy,db,store,a}=fixture(t,{isDeploymentDraining:()=>stop});
 const first=order('10013'),other=order('10006'),before=p.profile();
 assert.throws(()=>buy({...first,item:'10243'}),{status:400});
 assert.throws(()=>buy({...first,currency:'crystals'}),{status:400});
 assert.throws(()=>buy({...first,ticket:other.ticket}),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...first,price:1}),{code:'ISLAND_QUOTE'});
 p.visit('termitarium',20);assert.throws(()=>buy(first),{code:'ISLAND_ROOM'});
 p.visit('termitarium');stop=true;assert.throws(()=>buy(first),{code:'ISLAND_PAUSE'});stop=false;
 db.exec("CREATE TRIGGER no_sale BEFORE INSERT ON island_receipts BEGIN SELECT RAISE(ABORT,'sale-fault'); END");
 assert.throws(()=>buy(first),/sale-fault/);db.exec("DROP TRIGGER no_sale");
 assert.deepEqual(p.profile().inventory,before.inventory);assert.equal(p.profile().coins,before.coins);
 buy(first);assert.throws(()=>buy(other),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...other,requestId:first.requestId}),{code:'ISLAND_CONFLICT'});
 store.savePosition(a,{scene:'shichang01',server:1,visitOwner:''});
 const trade=body=>store.fleaAction(a,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(a,1).flea.version,...body});
 const {stall}=trade({action:'rent',slot:1});
 trade({action:'list',stallId:stall.stallId,category:'caps',itemId:'10013',quantity:1,unitPrice:20});
 p.visit('termitarium');assert.ok(read().sportsHats.find(g=>g.id==='10013').listed);
 assert.throws(()=>buy(order('10013')),{code:'ISLAND_OWNED'});
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',111) WHERE account=?").run(a);
 assert.throws(()=>buy(order('10211')),{code:'ISLAND_FUNDS'});
 assert.equal(p.profile().coins,111);
});

test('运动货架 · 取消、重发原单、持有后定位背包，拒收篡改的价格、收款及款式',async t=>{
 const x=fixture(t),call=await activityApi(t,x),first=await call(x.p,'island');
 async function checkout(){
  const c=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
  await c.reply(structuredClone(first));c.btn('运动八折').click();c.btn('星座盒帽').click();
  c.btn('清凉系列').click();c.btn('运动八折').click();
  c.btn('购买帅气小贝').click();c.btn('再想想').click();assert.equal(c.requests.length,1);
  c.btn('购买跑跑摩托').click();c.btn('确定').click();return c;
 }
 const c=await checkout(),b=c.requests.at(-1).body;assert.equal(b.price,320);assert.equal(b.currency,'coins');
 const post=()=>call(x.p,'island/action',b);
 const pair=await Promise.all([post(),post()]);assert.deepEqual(pair.map(v=>v.replayed).sort(),[false,true]);
 c.pending.shift().reject(Error('丢失回复'));await new Promise(r=>setImmediate(r));
 c.btn('核对收据').click();assert.deepEqual(c.requests.at(-1).body,b);await c.reply(await post());
 assert.equal(c.adopted.length,1);assert.match(c.byId('hint').textContent,/原收据/);
 c.btn('试戴跑跑摩托').click();assert.equal(c.messages.at(-1).destination,'10006');
 for(const tamper of [
  d=>d.receipt.coins++,d=>d.receipt.payment.balanceAfter++,d=>d.receipt.payment.currency='crystals',
  d=>d.sportsHats.pop(),d=>d.sportsHats[2].price=9,d=>d.sportsHats[3].owned=false,d=>d.profile.coins++
 ]){
  const ui=await checkout(),data=structuredClone(pair.find(r=>!r.replayed));
  data.receipt.requestId=data.receipt.payment.requestId=ui.requests.at(-1).body.requestId;
  tamper(data);await ui.reply(data);assert.equal(ui.adopted.length,0);assert.ok(ui.btn('核对收据'));
 }
});
