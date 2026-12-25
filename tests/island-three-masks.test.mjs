import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import counter from './helpers/scene-counter.cjs';
import * as IslandBoard from '../public/legacy/canvas/island/board.mjs';

function fixture(t,options={}){
 const x=sceneActivity(t,options),p=x.player('春风入画','termitarium'),a=p.account;
 const credit=coins=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,a);
 credit(20000);
 const read=()=>x.store.getIsland(a,p.context);
 const order=item=>{
  const {island:{scene,server},maskHats}=read();
  const {price,currency,ticket}=maskHats.find(g=>g.id===item);
  return {action:'ant-hat',requestId:randomUUID(),item,price,currency,ticket,server,scene,confirmed:true};
 };
 const buy=b=>x.store.islandAction(a,b,p.context);
 return {...x,p,a,credit,read,order,buy};
}

const start=Date.parse('2012-05-16T16:00:00Z'),end=start+86400000;
const pair=[['diaochan','貂蝉面具'],['zhenji','甄姬面具']];

test('三国面具 · 只在北京 5 月 17 日九折，两份原收据跨年仍可核对',t=>{
 const {p,db,read,tick,now,buy,order,credit}=fixture(t);
 tick(start-now()-1);
 const yesterday=read(),full=order('zhenji');
 assert.deepEqual(yesterday.maskHats.map(g=>[g.id,g.name]),pair);
 assert.ok(yesterday.maskHats.every(g=>g.price===10000&&g.expiresAt===null));
 tick(1);assert.throws(()=>buy(full),{code:'ISLAND_QUOTE'});
 const opening=read();
 assert.ok(opening.maskHats.every(g=>g.currency==='coins'&&g.listPrice===10000&&g.price===9000&&g.expiresAt===end&&!g.points));
 assert.ok([...opening.lightHats,...opening.girlsHats].every(g=>g.expiresAt===null));
 credit(8999);assert.throws(()=>buy(order('zhenji')),{code:'ISLAND_FUNDS'});credit(18000);
 const orders=[];
 for(const [id,name] of pair){
  const b=order(id);
  if(id==='zhenji')tick(end-1-now());
  for(const price of [8000,9001,10000])assert.throws(()=>buy({...b,price}),{code:'ISLAND_QUOTE'});
  const {receipt:r,profile}=buy(b);
  assert.deepEqual(profile.inventory.caps.at(-1),[id,name,0,'Infinity']);
  assert.equal(r.payment.coinsSpent,9000);assert.equal(r.expiresAt,end);
  assert.throws(()=>buy(order(id)),{code:'ISLAND_OWNED'});
  orders.push([b,r]);
 }
 tick(1);assert.ok(read().maskHats.every(g=>g.owned&&g.price===10000&&g.expiresAt===null));
 tick(Date.parse('2013-05-16T16:00:00Z')-now());
 for(const [b,r] of orders){
  const replay=buy(b);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,r);
 }
 assert.ok(read().maskHats.every(g=>g.owned&&g.price===9000));
 assert.equal(p.profile().coins,0);assert.equal(p.profile().inventory.caps.length,2);
 assert.deepEqual(read().boxCrystals,opening.boxCrystals);
 assert.equal(db.prepare('SELECT count(*) n FROM island_receipts').get().n,2);
});

test('社区与蚂蚁商城共用貂蝉面具，社区保持原价，已买未戴不加点',t=>{
 for(const antFirst of [true,false]){
  const {now,tick,store,p,a,read,buy,order}=fixture(t);
  tick(start-now());
  const regular=()=>store.purchase(a,'diaochan');
  if(antFirst){
   buy(order('diaochan'));assert.throws(regular,{code:'ALREADY_OWNED'});
  }else{
   regular();assert.throws(()=>buy(order('diaochan')),{code:'ISLAND_OWNED'});
  }
  assert.ok(read().maskHats[0].owned);assert.equal(p.profile().coins,antFirst?11000:10000);
  assert.equal(p.profile().inventory.caps.filter(c=>c[0]==='diaochan').length,1);
  p.visit('midao');
  store.yinweiMissionAction(a,{action:'guard',missionId:1},p.context);
  store.kuntaAction(a,{action:'enroll',expectedRevision:0,requestId:randomUUID()},p.context);
  const wear=hat=>store.updateProfile(a,{outfit:{hat}});
  assert.throws(()=>wear('zhenji'),{code:'ITEM_NOT_OWNED'});
  assert.equal(store.getKunta(a).kunta.combat.maxHp,60);
  wear('diaochan');
  const v=store.getPublicKunta(a);
  assert.equal(v.capMask,'貂蝉面具');assert.equal(v.loadout.mask,null);
  assert.deepEqual(v.stats.total,{stamina:66,strength:7,agility:12});
  assert.ok(!('bag' in v));assert.equal(v.revision,1);
  wear('default');assert.equal(store.getPublicKunta(a).capMask,undefined);
  assert.equal(store.getKunta(a).kunta.combat.maxHp,60);
 }
});

test('实战锁定开局的三国面具，换装不回填，装备独立面具时只取后者',t=>{
 const {now,tick,store,p,a,buy,order}=fixture(t);
 tick(start-now()+3600000);
 for(const [id] of pair)buy(order(id));
 p.visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1},p.context);
 const read=()=>store.getKunta(a).kunta;
 const play=(action,data={})=>store.kuntaAction(a,{action,requestId:randomUUID(),
  ...(action==='expeditionTurn'?{}:{expectedRevision:read()?.revision??0}),...data},p.context).kunta;
 const starter=play('enroll');p.visit('6');
 const wear=hat=>store.updateProfile(a,{outfit:{hat}});
 wear('zhenji');
 const stats=read();
 assert.deepEqual(stats.stats.total,{stamina:66,strength:8,agility:11});
 assert.equal(stats.combat.attackDamage,12);assert.equal(stats.combat.moveSpeed,183);
 const begin=()=>play('startExpedition',{areaId:2301,depth:0,gate:0}).expedition;
 assert.throws(()=>play('startExpedition',{areaId:2301,depth:0,gate:0,capMask:'甄姬面具'}),{code:'KUNTA_FIELDS'});
 const bag=()=>read().bag.filter(m=>m.type==='mask');
 assert.equal(bag().length,0);
 for(let i=0;i<3&&!bag().length;i++){
  let b=begin();assert.equal(b.playerMaxHp,i===0?66:60);
  wear('default');assert.equal(read().combat.maxHp,60);
  for(let t=0;t<12&&b.status==='active';t++){
   tick(401);b=play('expeditionTurn',{expeditionId:b.id,turn:b.turn,move:'attack'}).expedition;
   assert.equal(b.playerMaxHp,i===0?66:60);
  }
  assert.equal(b.status,'won');
 }
 const [mask]=bag();assert.ok(mask);
 wear('diaochan');
 const equipped=play('equip',{slot:'mask',instanceId:mask.instanceId});
 assert.equal(equipped.capMask,undefined);assert.equal(equipped.combat.capMask,undefined);
 for(const key of Object.keys(mask.bonuses))assert.equal(equipped.stats.bonus[key],starter.stats.bonus[key]+mask.bonuses[key]);
 assert.equal(p.profile().outfit.hat,'diaochan');
 const removed=play('unequip',{slot:'mask'});
 assert.equal(removed.capMask,'貂蝉面具');assert.deepEqual(removed.stats.total,{stamina:66,strength:7,agility:12});
 assert.equal(bag().length,1);assert.equal(p.profile().inventory.caps.length,2);
});

test('面具寄售 · 已托管的不能再买，甄姬售出后只在买家背包，卖家核对旧单不补发',t=>{
 const {now,tick,read,p,a,player,store,order,buy}=fixture(t);
 tick(start+10*3600000-now());
 const first=order('zhenji'),paid=buy(first);
 const old=order('diaochan');
 assert.throws(()=>buy({...old,ticket:first.ticket}),{code:'ISLAND_QUOTE'});
 assert.throws(()=>buy({...old,currency:'crystals'}),{status:400});
 store.savePosition(a,{scene:'shichang01',server:1,visitOwner:''});
 const trade=(user,body)=>store.fleaAction(user,{zone:1,requestId:randomUUID(),expectedVersion:store.getFlea(user,1).flea.version,...body});
 const {stall:{stallId}}=trade(a,{action:'rent',slot:1});
 const {listing}=trade(a,{action:'list',stallId,category:'caps',itemId:'zhenji',quantity:1,unitPrice:220});
 assert.equal(listing.icon,'/legacy/canvas/mall/assets/wear/custom/zhenji/s.png');
 p.visit('termitarium');assert.ok(read().maskHats[1].listed);
 assert.throws(()=>buy(order('zhenji')),{code:'ISLAND_OWNED'});
 const q=player('一盏小灯','shichang01'),b=q.account,opened=trade(b,{action:'openShelf',stallId});
 trade(b,{action:'buy',stallId,listingId:listing.listingId,quantity:1,quotedUnitPrice:220,
   expectedListingVersion:listing.version,openReceiptId:opened.openReceipt.receiptId});
 q.visit('termitarium');
 const green=store.getIsland(b,q.context).maskHats[1];
 assert.ok(green.owned&&!green.listed);assert.equal(q.profile().coins,2780);
 assert.deepEqual(q.profile().inventory.caps,[['zhenji','甄姬面具',0,'Infinity']]);
 const replay=buy(first);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,paid.receipt);
 assert.equal(p.profile().coins,11020);assert.equal(p.profile().inventory.caps.length,0);
 assert.ok(!read().maskHats[1].listed&&!read().maskHats[1].owned);
 assert.throws(()=>buy(old),{code:'ISLAND_QUOTE'});
 assert.equal(buy(order('zhenji')).profile.coins,2020);
});

test('面具收据 · 过零点不按旧价首次购买，已扣款可核对，加成说明和新报价相符',async t=>{
 const x=fixture(t),call=await activityApi(t,x);
 x.tick(end-x.now()-30);
 const first=await call(x.p,'island');
 const ui=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
 await ui.reply(structuredClone(first));ui.btn('面具九折').click();
 assert.deepEqual(ui.byId('list').children.map(c=>c.children.find(e=>e.tag==='small').textContent),
  ['体力 +6　力量 +1　敏捷 +2','体力 +6　力量 +2　敏捷 +1']);
 ui.btn('购买貂蝉面具').click();ui.btn('确定').click();
 const b=ui.requests.at(-1).body,post=()=>call(x.p,'island/action',b);
 const sale=await post();assert.equal(sale.profile.coins,11000);
 ui.pending.shift().reject(Error('丢失'));await new Promise(r=>setImmediate(r));
 const old=x.order('zhenji');x.tick(30);
 assert.throws(()=>x.buy(old),{code:'ISLAND_QUOTE'});assert.equal(x.p.profile().coins,11000);
 ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,b);await ui.reply(await post());
 assert.equal(ui.adopted.length,1);assert.match(ui.byId('hint').textContent,/原收据/);
 ui.btn('女孩系列').click();ui.btn('三国面具').click();ui.btn('购买甄姬面具').click();
 ui.btn('确定').click();assert.equal(ui.requests.at(-1).body.price,10000);
 await ui.reply(await call(x.p,'island/action',ui.requests.at(-1).body));assert.equal(ui.owner.coins,1000);
 for(const corrupt of [v=>v.maskHats.pop(),v=>v.maskHats.reverse(),v=>v.maskHats[1].name='紫',
    v=>v.maskHats[1].price=8000,v=>v.maskHats[0].listPrice=10001,v=>v.maskHats[1].points++,
    v=>v.maskHats[0].expiresAt=end+6*86400000,v=>v.antQuotedAt=end,v=>delete v.maskHats]){
   const copy=structuredClone(first);corrupt(copy);
   const bad=counter('island','termitarium','#shop',{IslandBoard},structuredClone(first.profile));
   await bad.reply(copy);assert.ok(bad.btn('刷新')&&!bad.btn('面具九折'));
 }
});

test('道场和擂台保留开战时的面具，战后换装不改旧战报',t=>{
 const x=fixture(t),{p,a,store,buy,order,player,db}=x;
 x.tick(start+4*3600000-x.now());
 buy(order('diaochan'));
 const q=player('洛水','termitarium'),b=q.account;
 db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',10000) WHERE account=?").run(b);
 const {price,currency,ticket}=store.getIsland(b,q.context).maskHats[1];
 store.islandAction(b,{action:'ant-hat',requestId:randomUUID(),item:'zhenji',price,currency,ticket,
  server:1,scene:'termitarium',confirmed:true},q.context);
 for(const [user,hat] of [[p,'diaochan'],[q,'zhenji']]){
  const {account,context}=user;
  store.updateProfile(account,{outfit:{hat}});user.visit('midao');
  store.yinweiMissionAction(account,{action:'guard',missionId:1},context);
  store.kuntaAction(account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},context);
  user.visit('meditationRoom');
 }
 const {day,venue}=store.getSparring(a,{target:b}).visit;
 const cmd={action:'spar',day,server:1,target:b,mode:'challenge',opponent:b,
  opponentRevision:venue.kunta.revision,expectedRevision:1,requestId:randomUUID()};
 const fight=()=>store.kuntaAction(a,cmd,p.context).sparring;
 const movie=fight();
 assert.equal(movie.me.capMask,'貂蝉面具');assert.equal(movie.enemy.capMask,'甄姬面具');
 for(const v of [movie.me,movie.enemy]){
  assert.equal(v.stamina,66);assert.equal(v.loadout.mask,null);
  assert.doesNotMatch(JSON.stringify(v),/instanceId|inventory|outfit/);
 }
 store.updateProfile(b,{outfit:{hat:'default'}});
 assert.equal(store.getPublicKunta(b).capMask,undefined);
 assert.deepEqual(fight(),movie);
 p.visit('leitai');
 const ring={action:'fight',key:'all',requestId:randomUUID(),ticket:store.getRing(a,p.context).ring.ticket};
 const hit=()=>store.ringAction(a,ring,p.context).receipt.fight;
 const saved=hit();
 assert.equal(saved.me.capMask,'貂蝉面具');assert.equal(saved.me.loadout.mask,null);
 store.updateProfile(a,{outfit:{hat:'default'}});
 assert.deepEqual(hit(),saved);
});

test('训练营独立冻结开战时的面具，卸下不改变战中伤害',t=>{
 const x=fixture(t),{p,a,store,buy,order}=x;
 x.tick(Date.parse('2012-08-10T05:00:00Z')-x.now());
 buy(order('zhenji'));store.updateProfile(a,{outfit:{hat:'zhenji'}});
 p.visit('midao');store.yinweiMissionAction(a,{action:'guard',missionId:1},p.context);
 const act=body=>store.kuntaAction(a,{requestId:randomUUID(),...body},p.context);
 act({action:'enroll',expectedRevision:0});p.visit('9');
 const {day}=store.getKunta(a).camp;
 act({action:'startCamp',server:1,expectedRevision:1,day,mode:'challenge',drill:'stamina',confirmed:true});
 const read=()=>store.getKunta(a),started=read().camp.battle;
 assert.equal(started.combat.capMask,'甄姬面具');assert.equal(started.combat.attackDamage,12);
 store.updateProfile(a,{outfit:{hat:'default'}});
 assert.equal(read().kunta.capMask,undefined);
 x.tick(700);act({action:'campTurn',expectedRevision:read().kunta.revision,server:1,campId:started.id,turn:0,move:'attack'});
 assert.deepEqual(read().camp.battle.combat,started.combat);
});
