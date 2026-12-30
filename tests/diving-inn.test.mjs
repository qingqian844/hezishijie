import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {serverFixture,noon} from './video-room-fixture.mjs';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {DAY,HOUR,QUOTE_MS,price} from '../public/legacy/canvas/diving-inn/rates.mjs';

const err=k=>({code:'DIVING_INN_'+k});
function cabin(t,options={}){
  let draining=false;
  const x=sceneActivity(t,{isDeploymentDraining:()=>draining});
  const p=x.player('蓝鲸','matou'),{account,context,profile,visit}=p,{store,db}=x;
  const cash=coins=>{
    const state=profile();state.coins=coins;
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(state),account);
  };
  const pulse=(online=true)=>store.recordOnlinePresence(account,online);
  const rent=(days=1)=>store.rentQuayGear(account,{item:'shark',days,requestId:randomUUID()},context);
  cash(1000);pulse();if(!options.noHat)rent();
  visit('inn');
  const get=()=>store.getDivingInn(account,context).inn;
  const make=(action,extra={})=>{
    const {scene,server}=profile();
    return {action,requestId:randomUUID(),owner:account,scene,server,...extra};
  };
  const offer=(plan='A',days=1)=>make('offer',{plan,days,read:true});
  const payment=q=>make('pay',{order:q.id,plan:q.plan,days:q.days,amount:q.amount,confirmed:true});
  const out=()=>make('checkout',{order:get().stay.id,confirmed:true});
  const send=b=>store.divingInnAction(account,b,context);
  const book=(plan='A',days=1)=>{
    const q=send(offer(plan,days)).inn.offer;
    visit('divingroom');return send(payment(q));
  };
  const offline=ms=>{pulse(false);x.tick(ms);pulse(true);};
  const ordinary=()=>db.prepare('SELECT coalesce(sum(online_ms),0) ms FROM online_gift_days WHERE account=?').get(account).ms;
  const receipts=()=>db.prepare('SELECT count(*) n FROM diving_inn_receipts').get().n;
  const ledger=()=>db.prepare('SELECT count(*) n FROM diving_inn_credits').get().n;
  return {...x,p,account,context,profile,visit,get,make,offer,payment,out,send,book,rent,pulse,cash,ordinary,
    offline,receipts,ledger,pause:on=>draining=on};
}

test('潜水客栈 · 原免费客房不触发订单，按须知核价、进本人客房确认后才付费',async t=>{
  const x=cabin(t),{profile,visit}=x,api=await activityApi(t,x);
  const post=b=>api(x.p,'diving-inn/action',b),read=()=>api(x.p,'diving-inn');
  const before=profile().coins;
  visit('divingroom');x.offline(HOUR);assert.equal(x.get().stay,null);assert.equal(x.get().age.inn,0);
  assert.equal((await post(x.offer())).code,'DIVING_INN_PLACE');
  visit('inn');assert.equal((await read()).inn.coins,before);
  const b=x.offer(),q=(await post(b)).inn.offer;
  assert.equal(q.amount,30);assert.equal(q.expiresAt,x.now()+QUOTE_MS);assert.equal(profile().coins,before);
  assert.equal((await post(b)).replayed,true);assert.equal((await post(x.payment(q))).code,'DIVING_INN_PLACE');
  visit('divingroom');const pay=x.payment(q),wrong={...pay,confirmed:false};
  assert.equal((await post(wrong)).status,400);
  const responses=await Promise.all([post(pay),post(pay)]);
  assert.equal(responses.filter(r=>r.replayed).length,1);
  assert.equal(responses[0].inn.stay.id,q.id);assert.equal(responses[1].inn.offer,null);
  assert.equal(profile().coins,before-30);assert.equal(x.receipts(),2);
  assert.throws(()=>x.send(x.payment(q)),err('STAY'));
  assert.throws(()=>x.send({...pay,plan:'C',amount:9}),err('REUSE'));
  assert.equal((await read()).inn.stay.until,x.now()+DAY);
});

test('潜水客栈 · 一整天离线折 12 小时，超时截止、鲨鱼帽已过期仍可结算，仅增一次盒龄',t=>{
  const x=cabin(t),quoted=x.book(),start=x.now();
  x.offline(2*DAY);const a=x.get();assert.equal(a.hat,false);
  assert.equal(a.stay.offlineMs,DAY);assert.equal(a.stay.creditMs,12*HOUR);
  assert.equal(a.stay.expired,true);assert.equal(a.age.level,0);assert.equal(x.ordinary(),0);
  const out=x.out(),r=x.send(out);assert.equal(r.inn.stay,null);
  assert.equal(r.inn.last.closedAt,x.now());assert.equal(r.receipt.early,false);
  assert.equal(r.inn.age.total,12*HOUR);assert.equal(r.inn.age.level,1);assert.equal(r.inn.age.remainingHours,8);
  assert.equal(r.inn.age.credit,0);assert.equal(r.inn.last.from,start);assert.equal(x.ledger(),1);
  x.visit('inn');assert.equal(x.send(out).replayed,true);
  assert.throws(()=>x.send({...out,scene:'inn',requestId:randomUUID()}),err('ORDER'));
  assert.equal(x.get().coins,quoted.inn.coins);assert.equal(x.ordinary(),0);
  assert.equal(x.db.prepare('SELECT count(*) n FROM citizen_growth').get().n,0);
  x.visit('townHall');const age=x.store.getGrowth(x.account,x.context).growth.age;
  assert.equal(age.inn,12*HOUR);assert.equal(age.total,12*HOUR);
  assert.deepEqual(x.db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('潜水客栈 · B、C 套餐分段累计整毫秒，连续上线、重复离线、提前退房以及普通出舱',t=>{
  const x=cabin(t),before=x.profile().coins;
  x.book('B',3);x.tick(15000);assert.equal(x.pulse().addedMs,15000);
  x.tick(HOUR);assert.equal(x.pulse().addedMs,0);
  assert.equal(x.get().stay.offlineMs,0);
  x.pulse(false);x.tick(1001);x.pulse(false);x.tick(1000);x.pulse(true);x.pulse(true);
  assert.equal(x.get().stay.offlineMs,2001);
  x.visit('inn');x.offline(2*HOUR);assert.equal(x.get().stay.offlineMs,2001);
  x.visit('divingroom');x.offline(3*HOUR-2001);x.visit('inn');
  const first=x.send(x.out());assert.equal(first.receipt.early,true);assert.equal(first.inn.age.inn,HOUR);
  assert.equal(first.inn.coins,before-54);assert.equal(first.inn.age.online,15000);
  x.book('C',7);x.offline(7*DAY);const second=x.send(x.out());
  assert.equal(second.receipt.creditMs,28*HOUR);assert.equal(second.inn.age.inn,29*HOUR);
  assert.equal(second.inn.age.total,29*HOUR+15000);assert.equal(second.inn.coins,before-54-63);
  assert.equal(x.ledger(),2);
});

test('潜水客栈 · 旧成长剂、旧领证状态和普通在线计龄不被住宿覆盖，跨日后仍按 10 小时进位',t=>{
  const x=cabin(t),prior=x.now()-DAY;
  x.db.prepare('INSERT INTO citizen_growth VALUES(?,?,?)').run(x.account,5*HOUR,prior);
  const state=x.get().age;assert.equal(state.credit,5*HOUR);assert.equal(state.issuedAt,prior);
  x.book();x.offline(10*HOUR-2);const finish=x.send(x.out());assert.equal(finish.inn.age.level,0);
  assert.equal(finish.inn.age.total,10*HOUR-1);assert.equal(finish.inn.age.credit,5*HOUR);
  x.tick(1);assert.equal(x.pulse().addedMs,1);assert.equal(x.get().age.level,1);assert.equal(x.ordinary(),1);
  for(let s=0;s<4;s++){x.tick(15000);x.pulse();}
  assert.equal(x.ordinary(),60001);assert.equal(x.get().age.issuedAt,prior);
  assert.equal(x.store.getOnlineGifts(x.account).onlineGifts.onlineMs,60001);
  assert.equal(x.db.prepare('SELECT bonus_ms FROM citizen_growth').get().bonus_ms,5*HOUR);
});

test('潜水客栈 · 缺帽、钱少、过期、换站、报价被替换、错误套餐、不是本人和越权字段',async t=>{
  const x=cabin(t,{noHat:true});
  assert.throws(()=>x.send(x.offer()),err('HAT'));
  x.visit('matou');x.rent();x.visit('inn');
  const before=x.get().coins;
  for(const invalid of [{plan:'X'},{plan:'a'},{days:0},{days:'1'},{days:8},{read:false},{extra:1}]){
    assert.throws(()=>x.send({...x.offer(),...invalid}),err('FORM'));
  }
  assert.throws(()=>x.send({...x.offer(),owner:'0000000'}),err('OWNER'));
  const stranger=x.player('海燕','inn');
  assert.throws(()=>x.store.getDivingInn(x.account,stranger.context),err('HERE'));
  const q1=x.send(x.offer('C',3)).inn.offer;
  assert.equal(x.send(x.make('cancel',{order:q1.id})).inn.offer,null);
  const q2=x.send(x.offer('B',1)).inn.offer,q=x.send(x.offer()).inn.offer;
  assert.equal(x.get().coins,before);
  x.visit('divingroom',2);assert.throws(()=>x.send(x.payment(q)),err('QUOTE'));
  x.visit('divingroom');assert.throws(()=>x.send(x.payment(q2)),err('QUOTE'));
  assert.throws(()=>x.send({...x.payment(q),amount:0}),err('FORM'));
  assert.throws(()=>x.send({...x.payment(q),plan:'B',amount:18}),err('QUOTE'));
  x.cash(29);assert.throws(()=>x.send(x.payment(q)),err('FUNDS'));assert.equal(x.get().coins,29);
  x.tick(QUOTE_MS);assert.equal(x.get().offer,null);assert.throws(()=>x.send(x.payment(q)),err('QUOTE'));
  assert.equal(x.ledger(),0);assert.equal(x.get().stay,null);
  const api=await activityApi(t,x);assert.equal((await api(x.p,'diving-inn/action',x.offer(),'https://invalid.test')).status,403);
});

test('潜水客栈 · 异常时钟不重复计时，断开重连在新站仍有本人订单和原收据',t=>{
  const x=cabin(t);x.book('A',3);
  x.offline(4*HOUR);assert.equal(x.get().stay.offlineMs,4*HOUR);
  x.tick(-HOUR);assert.equal(x.pulse(false).clockIgnored,true);x.tick(2*HOUR);x.pulse(true);
  assert.equal(x.get().stay.offlineMs,4*HOUR);
  x.pulse(false);x.tick(-HOUR);assert.equal(x.pulse(true).clockIgnored,true);
  x.tick(2*HOUR);x.pulse(true);assert.equal(x.get().stay.offlineMs,4*HOUR);
  x.pulse(false);x.tick(DAY);
  const sid=x.store.createSession(x.account);x.context.sessionId=sid.sessionId;
  x.actors.delete(x.account);
  x.store.savePosition(x.account,{scene:'divingroom',server:20,visitOwner:''});
  x.visit('divingroom',20);x.pulse(true);
  const out=x.out(),result=x.send(out);
  assert.equal(result.inn.last.station,1);assert.equal(result.inn.server,20);
  assert.equal(result.receipt.offlineMs,28*HOUR);assert.equal(x.ordinary(),0);
  x.visit('inn',20);x.visit('square',1);
  assert.deepEqual(x.send(out).receipt,result.receipt);assert.equal(x.ledger(),1);
});

test('潜水客栈 · 中断前未明确断开不估时，已断开的客房重启后按原边界一次结算',t=>{
  for(const off of [false,true]){
    const x=cabin(t);x.book();
    if(off)x.pulse(false);
    const next=createStore({filename:x.filename,now:x.now,getLiveActor:(account,ctx)=>
      x.actors.get(account)?.sessionId===ctx?.sessionId?x.actors.get(account):null});
    try{
      x.tick(12*HOUR);next.recordOnlinePresence(x.account,true);
      const d=next.getDivingInn(x.account,x.context).inn;
      assert.equal(d.stay.offlineMs,off?12*HOUR:0);
      next.recordOnlinePresence(x.account,true);
      assert.equal(next.getDivingInn(x.account,x.context).inn.stay.offlineMs,d.stay.offlineMs);
    }finally{next.close();}
  }
});

test('潜水客栈 · 停服时只核单及退房，付费和入账各自原子提交，余额、订单及原单一致',t=>{
  const x=cabin(t),before=x.get().coins;
  const q=x.send(x.offer('B',1)).inn.offer;x.visit('divingroom');const pay=x.payment(q);
  x.db.exec("CREATE TRIGGER stop_inn BEFORE INSERT ON diving_inn_receipts BEGIN SELECT RAISE(IGNORE); END;");
  assert.throws(()=>x.send(pay),err('SAVE'));assert.equal(x.get().coins,before);
  assert.equal(x.get().stay,null);assert.equal(x.get().offer.id,q.id);
  x.db.exec('DROP TRIGGER stop_inn');x.pause(true);assert.throws(()=>x.send(pay),err('PAUSE'));x.pause(false);
  const paid=x.send(pay);assert.equal(paid.inn.coins,before-price('B',1));
  x.offline(3*HOUR);const out=x.out();x.pause(true);
  assert.equal(x.send(pay).replayed,true);
  x.db.exec("CREATE TRIGGER stop_credit BEFORE INSERT ON diving_inn_credits BEGIN SELECT RAISE(IGNORE); END;");
  assert.throws(()=>x.send(out),err('SAVE'));assert.ok(x.get().stay);assert.equal(x.ledger(),0);
  x.db.exec('DROP TRIGGER stop_credit');
  assert.equal(x.send(out).receipt.creditMs,HOUR);assert.equal(x.send(out).replayed,true);
  assert.equal(x.get().age.inn,HOUR);assert.equal(x.ledger(),1);
});

test('潜水客栈 · 真实同账号顶号不算下线，明确断开再跨 3 日重登，只结已付天数',async t=>{
  const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});
  const dir=mkdtempSync(join(root,'inn-sockets-')),dataFile=join(dir,'rooms.sqlite');
  const x=await serverFixture(t,{dataFile}),db=new DatabaseSync(dataFile,{readOnly:true});
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  const api=x.create('星鲸'),a=await api.connect(),owner=api.p.account;
  const lease=()=>db.prepare('SELECT online,last_observed_at FROM online_gift_leases WHERE account=?').get(owner);
  const stay=()=>db.prepare('SELECT offline_ms,offline_at FROM diving_inn_stays WHERE account=?').get(owner);
  const read=async()=>{const d=await api.request('/api/diving-inn');assert.equal(d.status,200);return d.inn;};
  const post=(action,scene,fields)=>api.post({action,scene,server:1,owner,requestId:randomUUID(),...fields},'/api/diving-inn/action');
  await a.join('matou');
  assert.equal((await api.post({item:'shark',days:1,requestId:randomUUID()})).status,200);
  await a.join('inn');
  const q=(await post('offer','inn',{plan:'C',days:3,read:true})).inn.offer;
  await a.join('divingroom');
  const paid=await post('pay','divingroom',{plan:'C',days:3,order:q.id,amount:27,confirmed:true});
  assert.equal(paid.inn.stay.amount,27);
  x.advance(noon+17000);
  const kicked=once(a.ws,'close'),b=await api.connect();assert.equal((await kicked)[0],4009);
  await b.join('divingroom');assert.equal((await read()).stay.offlineMs,0);
  x.advance(noon+18000);const done=once(b.ws,'close');b.ws.close();await done;
  // The browser's close event can precede the server's disconnect by one task.
  for(let i=0;i<150&&lease().online;i++)await new Promise(r=>setTimeout(r,10));
  assert.equal(lease().online,0);assert.equal(stay().offline_at,noon+18000);
  x.advance(noon+3*DAY+HOUR);api.signIn();const c=await api.connect();
  await c.join('divingroom');const account=await read();
  assert.equal(account.stay.offlineMs,3*DAY-18000);assert.equal(account.hat,false);
  const checkout=await post('checkout','divingroom',{order:q.id,confirmed:true});
  assert.equal(checkout.receipt.creditMs,12*HOUR-3000);assert.equal(checkout.inn.age.online,18000);
  await c.join('inn');assert.equal((await read()).last.id,q.id);
});

test('潜水客栈 · 顶号和普通客房外断线均不加住宿时间，真正关窗后跨多天能保留不足一小时的余量',t=>{
  const x=cabin(t);x.book('B',7);
  x.store.recordOnlinePresence(x.account,false,{replaced:true});
  x.tick(147);x.pulse();assert.equal(x.get().stay.offlineMs,0);
  x.visit('inn');x.offline(DAY);assert.equal(x.get().stay.creditMs,0);
  x.visit('divingroom');x.offline(DAY+23*HOUR+5);x.offline(DAY+HOUR+1);
  const finish=x.send(x.out());
  assert.equal(finish.receipt.offlineMs,3*DAY+6);assert.equal(finish.receipt.creditMs,DAY+2);
  assert.equal(finish.inn.age.total,DAY+2);
});

test('潜水客栈 · 旧成长剂接上住宿能够照常满 16 岁领证，之后仍可超过旧成长剂上限',t=>{
  const x=cabin(t),a=x.account,ctx=x.context;
  x.db.prepare('INSERT INTO citizen_growth(account,bonus_ms) VALUES(?,?)').run(a,150*HOUR);
  x.book('A',1);x.offline(DAY);assert.equal(x.get().age.level,15);
  x.send(x.out());x.visit('inn');x.visit('townHall');
  const age=x.store.getGrowth(a,ctx).growth.age;
  assert.equal(age.level,16);assert.equal(age.nextDose,0);
  assert.equal(age.credit,150*HOUR);assert.equal(age.inn,12*HOUR);assert.equal(age.total,162*HOUR);
  const print={action:'print',requestId:randomUUID()},issued=x.store.growthAction(a,print,ctx);
  assert.equal(issued.growth.hasCard,true);assert.equal(issued.growth.age.issuedAt,x.now());
  assert.equal(x.store.growthAction(a,print,ctx).replayed,true);
  assert.throws(()=>x.store.growthAction(a,{...print,requestId:randomUUID()},ctx),{code:'GROWTH_ISSUED'});
  x.visit('matou');x.rent();x.visit('inn');x.book('A',7);x.offline(8*DAY);
  assert.equal(x.send(x.out()).inn.age.total,246*HOUR);
  assert.equal(x.ordinary(),0);assert.equal(x.ledger(),2);
  assert.equal(x.db.prepare('SELECT bonus_ms FROM citizen_growth WHERE account=?').get(a).bonus_ms,150*HOUR);
});
