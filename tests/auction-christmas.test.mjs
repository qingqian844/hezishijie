import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Readable} from 'node:stream';
import {DatabaseSync} from 'node:sqlite';
import {createApi} from '../server/api.mjs';
import {createStore} from '../server/store.mjs';
import {createAuctionStore} from '../server/auction-store.mjs';

const start=Date.UTC(2026,11,24,7),round=120000,day=86400000;
const ids=['10086','10031'];
const bid=({ticket,slot,lots},i=0,step=3)=>({slot,ticket,item:lots[i].item,step,requestId:randomUUID()});
const claim=({item,server,slot,price})=>({item,server,slot,price,confirmed:true,requestId:randomUUID()});

function game(t){
  let time=start,serial=7151000,paused=false;
  const actors=new Map(),now=()=>time;
  const store=createStore({filename:':memory:',now,accountNumber:()=>String(++serial),
    getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null,
    isDeploymentDraining:()=>paused});
  t.after(()=>store.close());
  const api=createApi({store,now,rateLimits:false});
  function player(name){
    const {account}=store.createUser({name,passwordHash:'scrypt$christmas-test'});
    const ctx=store.createSession(account);
    function go(server=1,scene='pyramid'){
      store.savePosition(account,{scene,server,visitOwner:''});
      actors.set(account,{scene,server,sessionId:ctx.sessionId});
    }
    go();
    return {account,ctx,go,read:()=>store.getChristmasAuction(account,ctx),
      offer:body=>store.bidChristmasAuction(account,body,ctx),
      take:body=>store.claimChristmasAuctionHat(account,body,ctx),
      profile:()=>store.getProfile(account)};
  }
  // Real API dispatch, no socket or persistent database.
  async function call(p,path='',body,status=200){
    const bytes=Buffer.from(JSON.stringify(body??{}));
    const req=Object.assign(Readable.from([bytes]),{url:'/api/auction/christmas'+path,method:body?'POST':'GET',
      socket:{remoteAddress:'127.0.0.1'},headers:{host:'local.invalid',origin:'http://local.invalid',
      'content-type':'application/json','content-length':String(bytes.length),
      ...(p?{cookie:'box_session='+p.ctx.token}:{})}});
    let code,data;
    await api(req,{writeHead(n){code=n;},end(raw){data=JSON.parse(raw);this.writableEnded=true;}});
    assert.equal(code,status,data.message);
    return data;
  }
  return {a:player('晶雪'),b:player('青梅'),actors,store,call,advance:n=>time+=n,pause:v=>paused=v};
}

test('圣诞拍卖 · 北京时间 24、25 日下午三点首轮标记，重温核对本人、站台和金字塔',async t=>{
  const {a,actors,call,advance}=game(t);
  for(let i=0;i<3;i++){
    advance(-1);assert.equal(a.read().anniversary,false);
    advance(1);const first=a.read();
    assert.equal(first.anniversary,i<2);
    assert.equal(first.ends-first.time,round);
    advance(round-1);assert.equal(a.read().anniversary,i<2);
    advance(1);assert.equal(a.read().anniversary,false);
    advance(day-round);
  }
  a.go(20);
  const page=await call(a);
  assert.equal(page.series,'christmas');assert.equal(page.anniversary,false);
  for(const k of ['lots','previous','prizes'])assert.deepEqual(page[k].map(x=>x.item),ids);
  assert.equal(page.free,30);assert.equal(page.budget,30);assert.equal(page.album,undefined);
  const order=bid(page);
  await call(null,'',undefined,401);
  await call(a,'?server=20',undefined,400);
  await call(a,'/bid',undefined,405);await call(a,'/claim',undefined,405);
  for(const extra of [{item:'10038'},{item:'christmas/10086'},{step:2},{series:'august'},{server:20},{price:1}])
    await call(a,'/bid',{...order,...extra},400);
  for(const patch of [{scene:'6'},{server:19},{owner:'7654321'},{teamId:9},{sessionId:'gone'}]){
    a.go(20);Object.assign(actors.get(a.account),patch);
    assert.equal((await call(a,'/bid',order,409)).code,'AUCTION_ROOM');
  }
  a.go(21);
  for(const [path,body] of [['',undefined],['/bid',order],['/claim',{}]])
    assert.equal((await call(a,path,body,403)).code,'AUCTION_STATION');
  a.go(20);
  assert.equal((await call(a,'/bid',order)).free,27);
});

test('同轮同款雪糕飞行器，普通图卡、八月与圣诞各认自己的报价、胜负、领取单',t=>{
  const {a,store,advance}=game(t),{account,ctx}=a;
  advance(round); // This two-minute slot also offers 10031 in the regular album.
  const regular=()=>store.getAuction(account,ctx),summer=()=>store.getAugustAuction(account,ctx);
  const card=bid(regular(),0,1),winter=bid(a.read(),1,3),august=bid(summer(),1,5);
  assert.equal(card.item,'10031');assert.equal(card.item,winter.item);
  assert.throws(()=>a.offer(card),{code:'AUCTION_STALE'});
  assert.throws(()=>store.bidAuction(account,winter,ctx),{code:'AUCTION_STALE'});
  assert.throws(()=>a.offer({...winter,ticket:august.ticket}),{code:'AUCTION_STALE'});
  store.bidAuction(account,card,ctx);
  store.bidAugustAuction(account,august,ctx);
  for(const r of [card,august])assert.throws(()=>a.offer({...winter,requestId:r.requestId}),{code:'AUCTION_CONFLICT'});
  assert.equal(a.read().prizes[1].state,'open');
  assert.equal(a.offer(winter).free,27);
  assert.equal(regular().free,29);assert.equal(summer().free,25);
  advance(round);
  assert.equal(a.read().previous[1].price,3);
  assert.equal(regular().previous[0].price,1);
  assert.equal(summer().previous[1].price,5);
  const first=claim(summer().prizes[1]),second=claim(a.read().prizes[1]);
  store.claimAuctionHat(account,first,ctx);
  assert.throws(()=>a.take(first),{code:'AUCTION_CLAIM_FIELDS'});
  assert.throws(()=>a.take({...second,requestId:first.requestId}),{code:'AUCTION_CONFLICT'});
  assert.equal(a.take(second).claim.name,'雪糕飞行器');
  assert.equal(store.claimAuctionHat(account,first,ctx).replayed,true);
  assert.deepEqual(regular().album,[{item:'10031',wins:1,recent:card.slot}]);
  assert.deepEqual(a.profile().inventory.caps.slice(-2),[
    ['10038','面包移动城堡',0,'Infinity','auction-august-v1'],
    ['10031','雪糕飞行器',0,'Infinity','auction-christmas-v1']]);
});

test('圣诞拍卖 · 双人恢复丢单、原站领取、两顶手动佩戴，不动余额或装束',async t=>{
  const {a,b,advance,store,call}=game(t);
  const before=[a.profile(),b.profile()],first=bid(a.read()),old=bid(b.read());
  assert.equal((await call(a,'/bid',first)).free,27);
  assert.equal((await call(b,'/bid',old,409)).code,'AUCTION_STALE');
  assert.equal((await call(b,'/bid',bid(b.read(),0,5))).free,22);
  const replay=await call(a,'/bid',first);
  assert.equal(replay.replayed,true);assert.equal(replay.receipt.price,3);
  assert.equal(replay.free,30);assert.equal(replay.lots[0].price,8);
  const other=bid(a.read(),1,1);
  await call(a,'/bid',other);
  const ticket=claim({item:'10031',slot:first.slot,price:1,server:1});
  advance(round-1);
  assert.equal((await call(a,'/claim',ticket,409)).code,'AUCTION_NOT_WON');
  advance(1);
  assert.deepEqual([a.profile(),b.profile()],before);
  assert.equal((await call(a,'/bid',other)).replayed,true);
  assert.equal((await call(a,'/bid',{...other,requestId:randomUUID()},409)).code,'AUCTION_ENDED');
  assert.equal((await call(b,'/claim',ticket,409)).code,'AUCTION_NOT_WON');
  assert.equal((await call(a,'/claim',{...ticket,confirmed:false},400)).code,'AUCTION_CLAIM_FIELDS');
  assert.equal((await call(a,'/claim',{...ticket,price:8},409)).code,'AUCTION_NOT_WON');
  a.go(2);
  assert.deepEqual(a.read().prizes[1],{item:'10031',state:'other',server:1,slot:first.slot,price:1});
  assert.equal((await call(a,'/claim',ticket,409)).code,'AUCTION_STATION');
  a.go();
  advance(round*10);
  for(const [player,i,name] of [[a,1,'雪糕飞行器'],[b,0,'急速滑板']]){
    const prior=player.profile(),award=player.read().prizes[i];
    assert.equal(award.state,'ready');
    assert.throws(()=>player.offer(bid(player.read(),i)),{code:'AUCTION_COLLECTED'});
    const body=player===a?ticket:claim(award);
    const [one,two]=await Promise.all([call(player,'/claim',body),call(player,'/claim',body)]);
    assert.deepEqual(one.claim,two.claim);assert.equal(one.claim.name,name);
    assert.deepEqual([one.replayed,two.replayed].sort(),[false,true]);
    assert.equal(one.prizes[i].state,'claimed');assert.equal(one.prizes[i].inBag,true);
    prior.inventory.caps.push([ids[i],name,0,'Infinity','auction-christmas-v1']);prior.revision++;
    assert.deepEqual(player.profile(),prior);
    assert.throws(()=>player.take({...body,price:4}),{code:'AUCTION_CONFLICT'});
    assert.throws(()=>player.take({...body,requestId:randomUUID()}),{code:'AUCTION_NOT_WON'});
    assert.equal(store.updateProfile(player.account,{outfit:{hat:ids[i]}}).outfit.hat,ids[i]);
    assert.equal(player.take(body).profile.outfit.hat,ids[i]);
    assert.deepEqual(store.getAuction(player.account,player.ctx).album,[]);
  }
});

test('圣诞拍卖 · 同场 30 枚筹码，超过即退，屏蔽仍保留价格，维护中仅能查旧单',t=>{
  const {a,b,advance,store,pause}=game(t);
  for(let i=0;i<5;i++){
    const p=i%2?b:a;
    p.offer(bid(p.read(),0,5));
  }
  const last=bid(a.read(),1,5);
  assert.equal(a.offer(last).free,0);
  assert.throws(()=>a.offer(bid(a.read())),{code:'AUCTION_LEADING'});
  assert.equal(b.offer(bid(b.read(),0,5)).free,0);
  assert.equal(a.read().free,25);
  assert.throws(()=>a.offer(bid(a.read(),0,1)),{code:'AUCTION_BUDGET'});
  store.blockFriend(a.account,b.account);
  assert.equal(a.read().lots[0].name,null);assert.equal(a.read().lots[0].price,30);
  advance(round);pause(true);
  assert.equal(a.read().previous[0].name,null);
  assert.equal(a.offer(last).replayed,true);
  const receipt=claim(a.read().prizes[1]);
  assert.throws(()=>a.take(receipt),{code:'AUCTION_PAUSE'});
  assert.throws(()=>a.offer(bid(a.read())),{code:'AUCTION_PAUSE'});
  pause(false);assert.equal(a.take(receipt).replayed,false);
  pause(true);assert.equal(a.take(receipt).replayed,true);
});

test('圣诞拍卖 · 带旧八月领取表重开，寄售、已持有、满包或保存失败不多发',t=>{
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec(`PRAGMA foreign_keys=ON;
    CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;
    CREATE TABLE auction_hat_claims(
      account TEXT NOT NULL REFERENCES users(account) ON DELETE CASCADE,
      item TEXT NOT NULL CHECK(item IN ('10037','10038')),
      server INTEGER NOT NULL CHECK(server BETWEEN 1 AND 20),slot INTEGER NOT NULL CHECK(slot>=0),
      price INTEGER NOT NULL CHECK(price BETWEEN 1 AND 30),request_id TEXT NOT NULL,claimed INTEGER NOT NULL,
      PRIMARY KEY(account,item), UNIQUE(account,request_id), UNIQUE(server,slot,item)
    ) STRICT;`);
  const one=(sql,...args)=>db.prepare(sql).get(...args),run=(sql,...args)=>db.prepare(sql).run(...args);
  const account='7000123',ctx={sessionId:'auction-test'},slot=start/round;
  const tx=fn=>{
    db.exec('BEGIN IMMEDIATE');
    try{const result=fn();db.exec('COMMIT');return result;}
    catch(e){db.exec('ROLLBACK');throw e;}
  };
  const p={account,server:1,scene:'pyramid',name:'小飞船',inventory:{caps:[]}};
  run('INSERT INTO users VALUES (?,?)',account,JSON.stringify(p));
  const old=claim({item:'10037',slot:slot-20,server:1,price:3});
  run('INSERT INTO auction_hat_claims VALUES (?,?,?,?,?,?,?)',account,old.item,1,old.slot,old.price,old.requestId,start-1);
  const get=()=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile);
  const save=p=>run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),account);
  const previous=one('SELECT * FROM auction_hat_claims');
  let reserved=true,broken=false,now=start;
  const open=()=>createAuctionStore({db,one,run,transaction:tx,now:()=>now,
    requireProfile:get,getLiveActor:()=>p,blocked:()=>false,reserved:(a,id)=>a===account&&id==='10086'&&reserved,
    persist:value=>{save(value);if(broken)throw Error('保存失败');}});
  let store=open();
  const read=()=>store.getChristmasAuction(account,ctx);
  const offer=q=>store.bidChristmasAuction(account,q,ctx);
  const take=q=>store.claimChristmasAuctionHat(account,q,ctx);
  assert.equal(store.claimAuctionHat(account,old,ctx).replayed,true);
  assert.deepEqual(read().prizes[0],{item:'10086',state:'owned',inBag:false});
  assert.throws(()=>offer(bid(read())),{code:'AUCTION_COLLECTED'});
  reserved=false;
  p.inventory.caps=[[10086,'急速滑板',0,'Infinity']];save(p);
  assert.deepEqual(read().prizes[0],{item:'10086',state:'owned',inBag:true});
  assert.throws(()=>offer(bid(read())),{code:'AUCTION_COLLECTED'});
  p.inventory.caps=[];save(p);
  offer(bid(read()));now+=round;
  const order=claim(read().prizes[0]);
  reserved=true;assert.throws(()=>take(order),{code:'AUCTION_NOT_WON'});reserved=false;
  p.inventory.caps=Array(10000).fill(['10029']);save(p);
  assert.throws(()=>take(order),{code:'AUCTION_BAG_FULL'});
  p.inventory.caps=[];save(p);
  broken=true;assert.throws(()=>take(order),/保存失败/);
  assert.equal(read().prizes[0].state,'ready');assert.deepEqual(get(),p);
  broken=false;assert.equal(take(order).replayed,false);
  store=open();
  assert.equal(take(order).replayed,true);
  assert.equal(get().inventory.caps.length,1);
  assert.deepEqual(one('SELECT * FROM auction_hat_claims'),previous);
  assert.equal(store.claimAuctionHat(account,old,ctx).replayed,true);
  save(p); // The hat left the bag after the original claim.
  assert.equal(take(order).prizes[0].inBag,false);
  assert.equal(read().prizes[0].state,'claimed');
  assert.deepEqual(get().inventory.caps,[]);
  assert.throws(()=>offer(bid(read())),{code:'AUCTION_COLLECTED'});
});
