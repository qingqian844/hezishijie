import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t,options){
 const g=sceneActivity(t,options),{now,tick,player,store}=g;
 const a=player('米诺同学','pyramid'),b=player('露珠','pyramid');
 tick(Date.parse('2012-08-11T06:00:00Z')-now());
 const read=(p=a)=>store.getAugustAuction(p.account,p.context);
 const bid=(body,p=a)=>store.bidAugustAuction(p.account,body,p.context);
 const claim=(body,p=a)=>store.claimAuctionHat(p.account,body,p.context);
 return {...g,a,b,read,bid,claim};
}
const slip=({ticket,slot,lots},index=0,step=3)=>({ticket,slot,item:lots[index].item,step,requestId:randomUUID()});
const take=({slot,server,item,price})=>({slot,server,item,price,confirmed:true,requestId:randomUUID()});

test('八月拍卖 · 北京时间两次下午两点、站台边界与普通图册相互独立',async t=>{
 const g=setup(t),{a,b,actors,read,tick,store}=g,call=await activityApi(t,g);
 const route='auction/august';
 assert.equal((await call(null,route)).status,401);
 assert.equal((await call(a,route+'?server=2')).status,400);
 for(let d=0;d<3;d++){
  if(d)tick(86400000);
  tick(-1);assert.equal(read().anniversary,false);
  tick(1);const round=read();
  assert.equal(round.anniversary,d<2);assert.equal(round.ends-round.time,120000);
  tick(120000);assert.equal(read().anniversary,false);tick(-120000);
 }
 a.visit('pyramid',20);
 const p=await call(a,route);assert.equal(p.status,200);
 assert.deepEqual(p.lots.map(r=>r.item),['10037','10038']);assert.equal(p.free,30);
 const offer=slip(p),post=body=>call(a,route+'/bid',body);
 for(const fields of [{item:'10029'},{item:10037},{step:9},{server:2},{item:'august/10037'},{account:b.account}])
  assert.equal((await post({...offer,...fields})).status,400);
 const regular=store.getAuction(a.account,a.context);
 assert.equal((await post({...offer,ticket:regular.ticket})).code,'AUCTION_STALE');
 assert.equal((await post(offer)).status,200);
 assert.equal(store.getAuction(a.account,a.context).free,30);
 assert.equal(read(b).lots[0].price,0);
 a.visit('pyramid',21);assert.equal((await call(a,route)).status,403);
 assert.equal((await post(offer)).status,403);
 a.visit('pyramid',20);actors.get(a.account).server=19;
 assert.equal((await call(a,route)).code,'AUCTION_ROOM');
 a.visit('1');assert.equal((await call(a,route)).code,'AUCTION_ROOM');
});

test('八月拍卖 · 双人加价、退筹码与落槌后再领取，同款不重发，可实际佩戴',async t=>{
 const g=setup(t),{a,b,store,read,tick,db}=g,call=await activityApi(t,g);
 const write=(body,p=a)=>call(p,'auction/august/bid',body),get=(body,p=a)=>call(p,'auction/august/claim',body);
 const before=[a.profile(),b.profile()],first=read(),old=slip(read(b));
 assert.throws(()=>store.updateProfile(a.account,{outfit:{hat:'10037'}}));
 const bid=slip(first),p=await write(bid);
 assert.equal(p.status,200);assert.equal(p.free,27);assert.equal(p.lots[0].mine,true);
 assert.equal((await write(bid)).replayed,true);
 assert.equal((await write(old,b)).code,'AUCTION_STALE');
 const over=await write(slip(read(b),0,5),b);assert.equal(over.free,22);
 assert.equal(read().free,30);assert.equal(read().lots[0].price,8);
 await write(slip(read(),1,1));
 const early=take({server:1,slot:first.slot,item:'10038',price:1});
 tick(119999);assert.equal((await get(early)).code,'AUCTION_NOT_WON');
 assert.equal(read().prizes[1].state,'open');tick(1);
 assert.deepEqual([a.profile(),b.profile()],before);
 assert.deepEqual(store.getAuction(a.account,a.context).album,[]);
 assert.equal(read().previous[1].mine,true);assert.equal(read(b).previous[0].mine,true);
 assert.equal(read().prizes[1].state,'ready');
 assert.equal((await write(slip(read(),1))).code,'AUCTION_COLLECTED');
 assert.equal((await get(early,b)).code,'AUCTION_NOT_WON');
 for(const patch of [{slot:0},{price:8},{item:'10037'},{confirmed:false},{server:2},{reward:1},{account:b.account}]){
  const wrong=await get({...early,...patch});assert.notEqual(wrong.status,200);
 }
 a.visit('pyramid',2);
 assert.deepEqual(read().prizes[1],{state:'other',server:1,slot:first.slot,price:1,item:'10038'});
 assert.equal((await get(early)).code,'AUCTION_STATION');
 a.visit('pyramid',1);tick(10*120000);
 db.exec("CREATE TRIGGER test_hat BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'test rollback'); END");
 assert.throws(()=>g.claim(early),/test rollback/);
 db.exec('DROP TRIGGER test_hat');
 assert.equal(db.prepare('SELECT count(*) AS n FROM auction_hat_claims').get().n,0);
 const all=await Promise.all([get(early),get(early),get(early)]);
 assert.ok(all.every(r=>r.status===200));assert.equal(all.filter(r=>!r.replayed).length,1);
 assert.deepEqual(all[0].claim,all[1].claim);
 assert.equal(all[0].prizes[1].state,'claimed');assert.equal(all[0].prizes[1].inBag,true);
 assert.equal((await get({...early,price:2})).code,'AUCTION_CONFLICT');
 assert.equal((await get({...early,requestId:randomUUID()})).code,'AUCTION_NOT_WON');
 const other=await get(take(read(b).prizes[0]),b);assert.equal(other.status,200);
 for(const [i,p,id,name] of [[0,a,'10038','面包移动城堡'],[1,b,'10037','小龙人']]){
  const profile=p.profile();assert.equal(profile.coins,before[i].coins);
  assert.deepEqual(profile.outfit,before[i].outfit);
  assert.deepEqual(profile.inventory.caps.filter(r=>r[0]===id),[[id,name,0,'Infinity','auction-august-v1']]);
  assert.equal(store.updateProfile(p.account,{outfit:{hat:id}}).outfit.hat,id);
  assert.equal(p.profile().outfit.hat,id);
  assert.deepEqual(store.getAuction(p.account,p.context).album,[]);
 }
 assert.equal(db.prepare('SELECT count(*) AS n FROM auction_hat_claims').get().n,2);
});

test('八月拍卖 · 同服总筹码、屏蔽、维护、重发与两场同型拍品不可串用',t=>{
 let paused=false;
 const {a,b,store,read,bid,claim,tick,db}=setup(t,{isDeploymentDraining:()=>paused});
 const ordinary=store.getAuction(a.account,a.context),regular=slip(ordinary);
 assert.equal(regular.item,'10037');
 store.bidAuction(a.account,regular,a.context);
 assert.equal(read().free,30);assert.equal(read().lots[0].price,0);
 assert.throws(()=>bid({...slip(read()),requestId:regular.requestId}),{code:'AUCTION_CONFLICT'});
 for(let i=0;i<5;i++){
  const p=i%2?b:a;
  bid(slip(read(p),0,5),p);
 }
 const move=slip(read(),1,5);bid(move);assert.equal(read().free,0);
 bid(slip(read(b),0,5),b);assert.equal(read().free,25);
 assert.throws(()=>bid(slip(read(),0,1)),{code:'AUCTION_BUDGET'});
 store.blockFriend(a.account,b.account);assert.equal(read().lots[0].name,null);
 const round=read();tick(120000);
 assert.equal(read().previous[0].name,null);assert.equal(read().prizes[1].state,'ready');
 const card=take(read().prizes[1]);
 paused=true;
 assert.equal(bid(move).replayed,true);
 assert.throws(()=>claim(card),{code:'AUCTION_PAUSE'});
 assert.throws(()=>bid(slip(read())),{code:'AUCTION_PAUSE'});
 paused=false;const paid=claim(card);assert.equal(paid.replayed,false);
 paused=true;assert.ok(claim(card).replayed);
 assert.deepEqual(store.getAuction(a.account,a.context).album,[{item:'10037',wins:1,recent:round.slot}]);
 assert.equal(db.prepare('SELECT count(*) AS n FROM auction_hat_claims').get().n,1);
});

function screen(t){
 const g=setup(t);
 let pulse,ms=0;
 const ui=counter('auction','pyramid','',{
  performance:{now:()=>ms},setInterval(fn){pulse=fn;return 1;},clearInterval(){}
 },g.a.profile());
 return {...g,...ui,regular:()=>g.store.getAuction(g.a.account,g.a.context),
  advance(time){ms+=time;g.tick(time);pulse();}};
}
const settle=()=>new Promise(resolve=>setImmediate(resolve));

test('八月拍卖 · 页面切换、举牌确认、错过落槌、断线后按原单领帽及背包跳转',async t=>{
 const {regular,read,bid,claim,btn,requests,adopted,advance,pending,reply,messages,owner}=screen(t);
 await reply(regular());btn('八月专场').click();
 assert.equal(requests.at(-1).url,'/api/auction/august');
 await reply(read());btn('拍卖须知').click();btn('本场竞拍').click();
 btn('举牌 面包移动城堡 加 3 枚').click();btn('再想想').click();
 assert.equal(requests.length,2);
 btn('举牌 小龙人 加 1 枚').click();advance(120000);await reply(read());
 assert.equal(btn('确定举牌'),undefined);
 btn('举牌 小龙人 加 3 枚').click();btn('确定举牌').click();
 const write=requests.at(-1);assert.equal(write.url,'/api/auction/august/bid');
 await reply(bid(write.body));assert.equal(adopted.length,0);
 advance(120000);await reply(read());
 btn('上场结果').click();advance(2800);await reply(read());
 btn('领取小龙人').click();btn('再想想').click();
 btn('我的拍品 · 待领').click();btn('领取小龙人').click();
 const take=btn('确认领取');take.click();take.click();
 assert.equal(pending.length,1);
 const order=requests.at(-1);assert.equal(order.url,'/api/auction/august/claim');
 claim(order.body);pending.shift().reject(new Error('中断'));await settle();
 assert.equal(adopted.length,0);advance(120000);
 btn('重试同一笔').click();assert.deepEqual(requests.at(-1).body,order.body);
 await reply(claim(order.body));assert.equal(adopted.length,1);
 assert.equal(owner.inventory.caps.filter(r=>r[0]==='10037').length,1);
 btn('去背包查看小龙人').click();assert.equal(messages.at(-1).destination,'10037');
});

test('八月拍卖 · 错位回执不会更新背包，切回常规图卡仍只能收图卡',async t=>{
 const s=screen(t),{btn,read,bid,reply,advance,claim,requests,adopted}=s;
 await reply(s.regular());btn('八月专场').click();await reply(read());
 btn('举牌 小龙人 加 1 枚').click();btn('确定举牌').click();
 await reply(bid(requests.at(-1).body));advance(120000);await reply(read());
 btn('我的拍品 · 待领').click();btn('领取小龙人').click();btn('确认领取').click();
 const result=claim(requests.at(-1).body);result.claim.item='10038';
 await reply(result);assert.equal(adopted.length,0);assert.equal(btn('去背包查看小龙人'),undefined);
 btn('只查结果').click();await reply(read());assert.equal(adopted.length,0);
 btn('去背包查看小龙人').click();assert.equal(requests.at(-1).url,'/api/session');
 btn('返回图卡场').click();await reply({profile:s.a.profile()});
 assert.equal(s.messages.length,0);assert.equal(adopted.length,0);
 await reply(s.regular());assert.ok(btn('我的图册 0 / 9'));
 assert.equal(btn('去背包查看小龙人'),undefined);
});

test('八月拍卖 · 丢失领取回执后只查结果，普通轮询不打断补读背包',async t=>{
 const s=screen(t),{btn,read,bid,reply,advance,claim,requests,adopted,pending}=s;
 await reply(s.regular());btn('八月专场').click();await reply(read());
 btn('举牌 小龙人 加 1 枚').click();btn('确定举牌').click();
 await reply(bid(requests.at(-1).body));advance(120000);await reply(read());
 btn('我的拍品 · 待领').click();btn('领取小龙人').click();btn('确认领取').click();
 claim(requests.at(-1).body);pending.shift().reject(new Error('中断'));await settle();
 btn('只查结果').click();await reply(read());assert.equal(adopted.length,0);
 btn('去背包查看小龙人').click();assert.equal(requests.at(-1).url,'/api/session');
 const lookup=pending.shift();
 advance(2800);await reply(read());
 lookup.resolve({profile:s.a.profile()});await settle();
 assert.equal(adopted.length,1);assert.equal(s.messages.at(-1).destination,'10037');
});
