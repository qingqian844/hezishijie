import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {paySession} from './helpers/theme-pay.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {themeWeek,weekTarget,weekCoins} from '../server/theme-pay.mjs';
import {themeDay} from '../server/theme-stream.mjs';

const no=(fn,code)=>assert.throws(fn,{code:'THEMEPAY_'+code});
const day=86400000;

test('主题周薪 · 北京周四开周，周三写满还要等到零点，按主盒号结算三千盒币',t=>{
 const {a,b,run,slip,full,collect,tick,now}=paySession(t);
 assert.equal(themeWeek(themeDay(Date.parse('2013-01-17T00:00:00+08:00'))),themeDay(Date.parse('2013-01-17T00:00:00+08:00')));
 assert.equal(slip().channel,null);run(a);const {week}=full();assert.equal(slip().total,weekTarget);
 assert.deepEqual(slip().counts,[5,5,5,5,5,5,5]);assert.equal(slip().ready,null);
 const before=a.profile(),other=b.profile();tick(Date.parse('2026-12-16T15:59:59.999Z')-now());
 no(()=>collect(a,week),'DUE');assert.equal(slip().week,week);tick(1);
 const fresh=slip();assert.equal(fresh.week,week+7);assert.equal(fresh.ready,week);assert.equal(fresh.total,0);
 assert.equal(slip(a,week).status,'ready');assert.equal(slip(b).ready,null);
 const paid=collect(a,week);assert.equal(paid.replayed,false);assert.equal(paid.pay.status,'claimed');
 assert.equal(paid.pay.coins,before.coins+3000);assert.equal(paid.pay.receipt.before,before.coins);
 assert.deepEqual(paid.pay.receipt.counts,[5,5,5,5,5,5,5]);assert.equal(paid.pay.receipt.after,paid.profile.coins);
 assert.equal(a.profile().coins,before.coins+weekCoins);assert.equal(a.profile().revision,before.revision+1);
 assert.deepEqual(a.profile().inventory,before.inventory);assert.deepEqual(b.profile(),other);
 assert.equal(slip().recent,week);assert.equal(slip().ready,null);no(()=>collect(a,week),'PAID');
});

test('主题周薪 · 只计公开稿，三十四条不足，迟审通过归原周，转发不增加数量',t=>{
 const {a,b,run,slip,full,tick,sendPost,reviewPost,request,reviewForward,collect,sample}=paySession(t);
 run(a,2);run(b);const {week,posts}=full(a,2);
 const x=sendPost(a,'小猫把月亮当作一盘小鱼干。'),y=sendPost(a,'小狗把星星认作小饼干。');
 const z=sendPost(a,'小乌龟想学跑步，先把闹钟调快了一格。');
 request(a,posts[2]);reviewForward('feature',posts[2]);reviewPost('approve',x);reviewPost('reject',z);sample(b);
 assert.equal(slip().total,34);tick(day);no(()=>collect(a,week),'DUE');assert.equal(slip(a,week).status,'short');
 assert.equal(slip().ready,null);reviewPost('approve',y);
 assert.equal(slip().ready,week);assert.equal(slip().total,0);
 assert.equal(collect(a,week).pay.receipt.total,35);
});

test('主题周薪 · 一天四条另一天六条可达平均，两周各领一次，新旧回单与余额分开看',t=>{
 const {a,run,slip,claim,full,tick,sendPost,reviewPost,payment,withdraw,collect}=paySession(t);
 run(a);const {week,posts}=full();withdraw(a,posts[0]);
 const extra=sendPost(a,'今天试着用七颗星星摆一艘小船。');reviewPost('approve',extra);
 assert.deepEqual(slip().counts,[4,5,5,5,5,5,6]);tick(day);full();tick(day);
 assert.equal(slip().ready,week+7);const coins=a.profile().coins;
 const q=claim(a,week+7),one=payment(a,q);assert.equal(slip().ready,week);
 const two=collect(a,week);assert.equal(two.pay.coins,coins+6000);
 assert.equal(slip().recent,week+7);assert.equal(slip().ready,null);
 const again=payment(a,q);assert.deepEqual(again.pay.receipt,one.pay.receipt);
 assert.equal(again.replayed,true);assert.equal(again.profile.coins,coins+6000);
 assert.equal(again.pay.receipt.after,coins+3000);assert.equal(again.pay.coins,coins+6000);
 no(()=>payment(a,{...q,week}),'CONFLICT');
});

test('主题周薪 · 领前撤稿会重新核算，领取后撤稿、停办或同主号再开办不冲销也不增发',t=>{
 const {a,run,slip,claim,full,tick,payment,withdraw,collect,act}=paySession(t);
 const id=run(a);const {week,posts}=full();tick(day);const q=claim(a,week);
 withdraw(a,posts[4]);no(()=>payment(a,q),'STALE');assert.equal(slip(a,week).total,34);
 no(()=>collect(a,week),'DUE');
 const next=full();tick(day);const order=claim(a,next.week),r=payment(a,order);
 withdraw(a,next.posts[0]);assert.equal(slip(a,next.week).total,35);act(a,'retire',{id});
 assert.equal(slip().channel,null);assert.equal(slip().recent,next.week);
 assert.deepEqual(slip(a,next.week).receipt,r.pay.receipt);
 const newId=run(a,2);assert.notEqual(newId,id);assert.equal(slip().total,0);
 no(()=>collect(a,next.week),'PAID');
 const replay=payment(a,order);assert.equal(replay.replayed,true);assert.equal(replay.pay.channel.id,id);assert.equal(replay.pay.channel.title,null);
 assert.equal(replay.profile.coins,r.profile.coins);assert.equal(replay.pay.receipt.number,1);
});

test('主题周薪 · 余额空间不足、保存中断和更新暂停都不丢资格，原单能复核',t=>{
 const {a,run,claim,slip,full,tick,payment,db,stop}=paySession(t);
 run(a);const {week}=full();tick(day);const q=claim(a,week);
 const set=n=>{
   const p=a.profile();p.coins=n;
   db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
 };
 set(999997001);no(()=>payment(a,q),'BALANCE');assert.equal(slip().ready,week);
 set(999997000);stop(true);no(()=>payment(a,q),'PAUSE');stop(false);
 const before=a.profile();
 db.exec("CREATE TRIGGER no_slip BEFORE INSERT ON theme_payments BEGIN SELECT RAISE(ABORT,'回单未保存'); END");
 assert.throws(()=>payment(a,q),/回单未保存/);assert.deepEqual(a.profile(),before);
 assert.equal(slip().ready,week);db.exec('DROP TRIGGER no_slip');
 const done=payment(a,q);assert.equal(done.pay.receipt.after,1_000_000_000);
 stop(true);assert.deepEqual(payment(a,q).pay,done.pay);assert.equal(a.profile().coins,1_000_000_000);
 assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});

test('主题周薪 · 金额和数量只由本机结算，错角色、换站或断线不可领，异站重开仍能查收据',t=>{
 const {a,b,run,full,base,actors,payment,claim,collect,slip,tick}=paySession(t);
 run(a);run(b);const {week}=full();tick(day);const q=claim(a,week);
 for(const patch of [{amount:9000},{goal:1},{counts:[35]},{week:week+1},{week:null},{revision:-1},{requestId:''},
   {confirmed:false},{action:'mark'},{theme:'星空'},{channel:'abc'}])no(()=>payment(a,{...q,...patch}),'FORM');
 no(()=>slip(a,week+14),'WEEK');no(()=>slip(a,week-7),'WEEK');
 no(()=>payment(a,{...q,channel:randomUUID()}),'OWNER');no(()=>payment(b,q),'ROOM');
 no(()=>payment(b,{...q,...base(b,'claim')}),'OWNER');assert.equal(slip(b).ready,null);
 const session=actors.get(a.account);actors.delete(a.account);no(()=>payment(a,q),'ROOM');actors.set(a.account,session);
 a.visit('book',20);no(()=>payment(a,q),'ROOM');
 const s=collect(a,week);a.visit('7',1);
 assert.deepEqual(slip(a,week).receipt,s.pay.receipt);assert.equal(slip(a,week).server,1);
 assert.equal(slip(a,week).receipt.server,20);no(()=>collect(a,week),'PAID');
});

test('主题周薪 HTTP · 两次并发领取只写一份账单，别人的主号看不到余额和回执',async t=>{
 const x=paySession(t),{a,b,run,full,tick,claim,base,db,store}=x;
 run(a);const {week}=full();run(b);tick(day);const q=claim(a,week),coins=a.profile().coins;
 const api=await activityApi(t,x),path='tuitui/theme-pay/action';
 assert.equal((await api(null,path,q)).status,401);assert.equal((await api(a,path,q,'https://example.org')).status,403);
 assert.equal((await api(a,path,q)).status,401);
 for(const p of [a,b]){
  const {server,scene}=p.profile();
  Object.assign(p.context,store.createSession(p.account));p.visit(scene,server);
 }
 assert.equal((await api(b,path,q)).status,409);
 const [one,two]=await Promise.all([api(a,path,q),api(a,path,q)]);
 assert.deepEqual([one.status,two.status],[200,200]);assert.notEqual(one.replayed,two.replayed);
 assert.deepEqual(one.pay,two.pay);assert.equal(one.profile.coins,coins+3000);
 const peer=await api(b,path,{...base(b,'read'),week});assert.equal(peer.status,200);
 assert.equal(peer.profile,undefined);assert.equal(peer.pay.receipt,null);assert.equal(peer.pay.coins,b.profile().coins);
 assert.ok(!JSON.stringify(peer).includes(a.account));assert.equal(db.prepare('SELECT count(*) n FROM theme_payments').get().n,1);
});

test('主题周薪 · 达标后停办只保存领取所需的数字，原主号重新开办仍能领取一次',t=>{
 const {a,b,run,slip,full,act,tick,collect,db,sample}=paySession(t);
 const id=run(a);const {week}=full();const before=a.profile().coins;
 db.exec("CREATE TRIGGER pause_retire BEFORE INSERT ON theme_operations BEGIN SELECT RAISE(ABORT,'模拟停办中断'); END");
 assert.throws(()=>act(a,'retire',{id}),/模拟停办中断/);
 assert.equal(db.prepare('SELECT count(*) n FROM theme_payments').get().n,0);db.exec('DROP TRIGGER pause_retire');
 act(a,'retire',{id});
 const s=slip();assert.equal(s.status,'current');assert.equal(s.channel.title,null);
 assert.equal(s.total,35);assert.equal(s.ready,null);no(()=>collect(a,week),'DUE');
 assert.equal(db.prepare('SELECT count(words) n FROM theme_entries').get().n,0);
 const next=run(a,2);sample(a);tick(day);
 const current=slip();assert.equal(current.channel.id,next);assert.equal(current.ready,week);
 const saved=slip(a,week);assert.equal(saved.channel.id,id);assert.equal(saved.total,35);
 assert.equal(saved.receipt,null);assert.equal(slip(b).ready,null);
 const claim=collect(a,week);assert.equal(claim.pay.receipt.number,1);assert.equal(claim.profile.coins,before+3000);
 assert.equal(slip().ready,null);no(()=>collect(a,week),'PAID');assert.equal(slip().recent,week);
});
