import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

function fixture(t,options={}){
 const x=sceneActivity(t,options),p=x.player('盛夏小灯泡','termitarium'),a=p.account;
 const read=()=>x.store.getIsland(a,p.context);
 const order=item=>{
  const {island:{scene,server},lightHats}=read();
  const {price,currency,ticket}=lightHats.find(g=>g.id===item);
  return {action:'ant-hat',requestId:randomUUID(),item,price,currency,ticket,server,scene,confirmed:true};
 };
 const buy=b=>x.store.islandAction(a,b,p.context);
 return {...x,p,a,read,order,buy};
}

const start=Date.parse('2012-07-04T16:00:00Z'),end=Date.parse('2012-07-11T16:00:00Z');
const five=[
 ['10091','彩灯小蓝'],['10090','彩灯小黄'],['10089','彩灯小红'],['10088','彩灯小绿'],['10087','彩灯小紫']
];

test('五色彩灯 · 开幕周北京零点切价，五笔各扣 320，收据跨年不重扣，其他柜不串价',t=>{
 const {now,tick,read,p,order,buy,db}=fixture(t);
 tick(start-1-now());
 const previous=read(),full=order('10091');
 assert.deepEqual(previous.lightHats.map(h=>[h.id,h.name]),five);
 assert.ok(previous.lightHats.every(h=>h.price===400&&h.expiresAt===null&&h.currency==='coins'));
 tick(1);assert.throws(()=>buy(full),{code:'ISLAND_QUOTE'});
 const first=read();
 assert.equal(first.antQuotedAt,start);
 assert.ok(first.lightHats.every(h=>h.price===320&&h.listPrice===400&&h.expiresAt===end));
 assert.ok([...first.girlsHats,...first.schoolHats].every(h=>h.price===h.listPrice&&h.expiresAt===null));
 const orders=[];
 for(const [id,name] of five){
   if(id==='10087')tick(end-1-now());
   const b=order(id),r=buy(b);
   assert.deepEqual(r.profile.inventory.caps.at(-1),[id,name,0,'Infinity']);
   assert.equal(r.receipt.payment.coinsSpent,320);
   assert.equal(r.receipt.payment.balanceAfter,3000-320*(1+orders.length));
   assert.equal(r.receipt.expiresAt,end);orders.push([b,r.receipt]);
   assert.throws(()=>buy(order(id)),{code:'ISLAND_OWNED'});
 }
 tick(1);assert.ok(read().lightHats.every(h=>h.price===400&&h.owned&&h.expiresAt===null));
 tick(Date.parse('2013-07-04T16:00:00Z')-now());
 assert.ok(read().lightHats.every(g=>g.price===320&&g.owned));
 for(const [original,receipt] of orders){
   const replay=buy(original);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,receipt);
 }
 assert.deepEqual(read().boxCrystals,first.boxCrystals);
 assert.equal(p.profile().coins,1400);assert.equal(p.profile().inventory.caps.length,5);
 assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,5);
 assert.equal(db.prepare('SELECT count(*) n FROM box_crystal_shop_receipts').get().n,0);
});

test('彩灯寄售 · 已托管的不能再买，小绿售出后只在买家背包，卖家核对旧单不补发',t=>{
 const {now,tick,read,p,a,player,store,order,buy}=fixture(t);
 tick(start+10*3600000-now());
 const first=order('10088'),paid=buy(first);
 const old=order('10089');
 assert.throws(()=>buy({...old,ticket:first.ticket}),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...old,currency:'crystals'}),{status:400});
 store.savePosition(a,{scene:'shichang01',server:1,visitOwner:''});
 const trade=(user,body)=>store.fleaAction(user,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(user,1).flea.version,...body});
 const {stall:{stallId}}=trade(a,{action:'rent',slot:1});
 const {listing}=trade(a,{action:'list',stallId,category:'caps',itemId:'10088',quantity:1,unitPrice:220});
 assert.equal(listing.icon,'/legacy/canvas/island/lights/10088-0.svg');
 p.visit('termitarium');assert.ok(read().lightHats[3].listed);
 assert.throws(()=>buy(order('10088')),{code:'ISLAND_OWNED'});
 const q=player('一盏小灯','shichang01'),b=q.account,opened=trade(b,{action:'openShelf',stallId});
 trade(b,{action:'buy',stallId,listingId:listing.listingId,quantity:1,quotedUnitPrice:220,
   expectedListingVersion:listing.version,openReceiptId:opened.openReceipt.receiptId});
 q.visit('termitarium');
 const green=store.getIsland(b,q.context).lightHats[3];
 assert.ok(green.owned&&!green.listed);assert.equal(q.profile().coins,2780);
 assert.deepEqual(q.profile().inventory.caps,[['10088','彩灯小绿',0,'Infinity']]);
 const replay=buy(first);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,paid.receipt);
 assert.equal(p.profile().coins,2700);assert.equal(p.profile().inventory.caps.length,0);
 assert.ok(!read().lightHats[3].listed&&!read().lightHats[3].owned);
 assert.throws(()=>buy(old),{code:'ISLAND_QUOTE'});
 assert.equal(buy(order('10088')).profile.coins,2380);
});

test('彩灯收据 · 过零点不按旧价首次购买，已扣款可核对，五色寓意和新报价相符',async t=>{
 const x=fixture(t),call=await activityApi(t,x);
 x.tick(end-x.now()-30);
 const first=await call(x.p,'island');
 const ui=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
 await ui.reply(structuredClone(first));ui.btn('彩灯八折').click();
 const badges=ui.byId('list').children.map(tile=>tile.children[0].textContent);
 assert.deepEqual(badges,['安静','光明与希望','热情','和平','神秘'].map(text=>'八折 · '+text));
 ui.btn('购买彩灯小黄').click();ui.btn('确定').click();
 const b=ui.requests.at(-1).body,post=()=>call(x.p,'island/action',b);
 const sale=await post();assert.equal(sale.profile.coins,2680);
 ui.pending.shift().reject(Error('丢失'));await new Promise(r=>setImmediate(r));
 const old=x.order('10087');x.tick(30);
 assert.throws(()=>x.buy(old),{code:'ISLAND_QUOTE'});assert.equal(x.p.profile().coins,2680);
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);await ui.reply(await post());
 assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/原收据/);
 ui.btn('女孩系列').click();ui.btn('彩灯盒帽').click();ui.btn('购买彩灯小紫').click();
 ui.btn('确定').click();assert.equal(ui.requests.at(-1).body.price,400);
 await ui.reply(await call(x.p,'island/action',ui.requests.at(-1).body));assert.equal(ui.owner.coins,2280);
 for(const corrupt of [v=>v.lightHats.pop(),v=>v.lightHats.reverse(),v=>v.lightHats[1].name='紫',
    v=>v.lightHats[4].price=400,v=>v.lightHats[4].listPrice=401,v=>v.lightHats[2].points++,
    v=>v.lightHats[0].expiresAt=end-1,v=>v.antQuotedAt=end,v=>delete v.lightHats]){
   const copy=structuredClone(first);corrupt(copy);
   const bad=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
   await bad.reply(copy);assert.ok(bad.btn('刷新')&&!bad.btn('彩灯八折'));
 }
});
