import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {wornPhantom,movementSpeed} from '../server/transport-rules.mjs';
import {dropExpiredRentals} from '../server/quay.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000,hat='10273',marker='envoy-purple-v1';
function setup(t){
 const x=sceneActivity(t),{store,player,db}=x;
 const a=player('天晴','4'),b=player('苇草','4');
 const read=(p=a)=>store.getEnvoy(p.account,p.context);
 function trial(p=a){
  p.visit('4');
  const {trial:{day,slot,ticket}}=store.getDreamTrial(p.account,p.context);
  return store.dreamTrialAction(p.account,{action:'claim',ticket,day,slot,confirmed:true,requestId:randomUUID()},p.context);
 }
 function extend(){
  a.visit('1');
  for(const action of ['start','claim']){
   const {station:{ticket,windowStart}}=store.getStationTrial(a.account,a.context);
   store.stationTrialAction(a.account,{action,ticket,windowStart,confirmed:true,requestId:randomUUID()},a.context);
  }
 }
 function order(p=a){
  const {envoy:{week,ticket}}=read(p);
  return {action:'purple',week,ticket,requestId:randomUUID(),confirmed:true};
 }
 const take=(body=order(),p=a)=>store.envoyAction(p.account,body,p.context);
 const wear=(id=hat)=>store.updateProfile(a.account,{outfit:{hat:id}});
 const count=()=>db.prepare('SELECT COUNT(*) n FROM envoy_purple_loans').get().n;
 function history(days=486){
  extend();
  const login=()=>{store.recordOnlinePresence(a.account,true);store.recordOnlinePresence(a.account,false);};
  for(let i=0;i<days;i++){login();x.tick(day);}
  login();
  // 数百天前领取体验时的登录已过期，回到车站前重新登录。
  Object.assign(a.context,store.createSession(a.account));a.visit('1');
 }
 return {...x,a,b,read,order,take,wear,count,trial,extend,history};
}

test('魅影进化 · 499 分不能领，500 分免费进化。点数来自本人出勤和体验，不消耗积分或蓝色灵哨',t=>{
 const {a,read,history,take,trial,order,count}=setup(t);
 history(485);trial();
 assert.equal(read().envoy.growth.total,499);
 assert.equal(read().envoy.purple.available,false);
 assert.throws(()=>take(),{code:'ENVOY_POINTS'});
 for(const more of [{points:500},{action:'orange'},{action:'rainbow'},{itemId:'10273'},{rank:3},{price:0},{confirmed:false}])
  assert.throws(()=>take({...order(),...more}),{code:'ENVOY_FORM'});
 assert.equal(count(),0);assert.deepEqual(a.profile().inventory.caps,[]);
 const fresh=setup(t);
 fresh.history();assert.equal(fresh.read().envoy.growth.total,499);
 assert.throws(()=>fresh.take(),{code:'ENVOY_EXPIRED'});
 fresh.trial();fresh.a.visit('mouth');
 const w=fresh.read().envoy;
 assert.equal(w.growth.total,500);assert.ok(w.purple.available);
 const old=fresh.take({...fresh.order(),action:'whistle'}).profile.inventory.caps[0];
 fresh.wear('10190');
 const before=fresh.a.profile(),request=fresh.order(),value=fresh.take(request);
 const row=[hat,'紫色灵哨',0,w.expiresAt,marker];
 assert.deepEqual(value.profile.inventory.caps,[old,row]);assert.equal(fleaItemDescriptor('caps',row),null);
 assert.deepEqual(value.profile.outfit,before.outfit);assert.equal(value.profile.coins,before.coins);
 assert.equal(value.receipt.points,500);assert.equal(value.envoy.growth.total,500);
 assert.equal(value.envoy.purple.available,false);assert.deepEqual(fresh.take(request).receipt,value.receipt);
 for(const action of ['cloak','whistle','wage','warrior','witch'])
  assert.throws(()=>fresh.take({...request,action}),{code:'ENVOY_CONFLICT'});
 assert.throws(()=>fresh.take(),{code:'ENVOY_TAKEN'});
 assert.equal(fresh.count(),1);fresh.trial(fresh.b);
 assert.throws(()=>fresh.take(fresh.order(fresh.b),fresh.b),{code:'ENVOY_POINTS'});
 assert.deepEqual(fresh.b.profile().inventory.caps,[]);
});

test('紫色灵哨 · 重开、继续体验、续用和到期各自核对，不影响刮刮机或同号旧物',t=>{
 const {a,db,store,filename,now,read,trial,history,tick,take,order,wear,count}=setup(t);
 history();trial();
 const body=order(),first=take(body);wear();
 assert.equal(movementSpeed(a.profile()),260);assert.equal(wornPhantom(a.profile()),true);
 assert.equal(fleaItemDescriptor('caps',a.profile().inventory.caps[0]),null);
 a.visit('bank');assert.equal(store.getPhantom(a.account,a.context).worn,false);
 const reader=createStore({filename,now});
 try{assert.equal(wornPhantom(reader.getProfile(a.account)),true);}finally{reader.close();}
 tick(14*3600000);trial();assert.equal(read().envoy.purple.available,true);
 assert.equal(read().envoy.growth.total,500);
 const renew=order(),result=take(renew),end=first.receipt.expiresAt+2*day;
 assert.equal(result.receipt.previous,first.receipt.expiresAt);
 assert.equal(result.receipt.expiresAt,end);assert.equal(result.profile.inventory.caps.length,1);
 assert.equal(result.profile.outfit.hat,hat);assert.equal(take(body).receipt.expiresAt,first.receipt.expiresAt);
 tick(end-now()-1);assert.equal(movementSpeed(a.profile()),260);
 tick();assert.equal(movementSpeed(a.profile()),100);assert.equal(a.profile().outfit.hat,'default');
 assert.deepEqual(a.profile().inventory.caps,[]);assert.equal(read().envoy.purple.available,false);
 assert.equal(take(renew).replayed,true);assert.equal(take(renew).envoy.purple.heldUntil,null);
 assert.equal(count(),2);assert.throws(()=>wear(),{code:'ITEM_NOT_OWNED'});
 const legacy={outfit:{hat},inventory:{caps:[[hat,'旧记录',0,1],['10190','旧灵哨',0,1,marker]]}};
 assert.equal(dropExpiredRentals(legacy,now()),false);assert.equal(wornPhantom(legacy),false);
 const p=a.profile();p.inventory.caps.push([hat,'保留',0,'Infinity']);
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
 assert.equal(read().envoy.purple.blocked,true);
});

test('紫色灵哨 · 旧票、错服、别人的会话和存盘中断，全部不能改变库存或冒领',async t=>{
 const x=setup(t),{a,b,history,trial,order,take,count,store,db}=x;
 const send=await activityApi(t,x),stale={context:{...a.context}};
 history();trial();const r=order();
 assert.equal((await send(null,'envoy/action',r)).status,401);
 assert.equal((await send(stale,'envoy/action',r)).status,401);
 assert.throws(()=>store.envoyAction(a.account,r,b.context),{code:'ENVOY_ROOM'});
 a.visit('4',2);assert.throws(()=>take(r),{code:'ENVOY_CHANGED'});a.visit('4');
 const old=a.profile();db.exec("CREATE TRIGGER reject_purple BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop'); END;");
 assert.throws(()=>take(r),/stop/);assert.equal(count(),0);assert.deepEqual(a.profile(),old);
 db.exec('DROP TRIGGER reject_purple');
 const one=await send(a,'envoy/action',r),two=await send(a,'envoy/action',r);
 assert.equal(one.status,200);assert.equal(two.replayed,true);
 assert.deepEqual(two.receipt,one.receipt);assert.equal(count(),1);
});

test('魅影进化 · 预览和取消不领，拒绝错分、错哨或重复行，回查原单再定位紫色灵哨',async t=>{
 const {a,read,history,trial,take,count}=setup(t);history();
 const waiting=counter('envoy','1','',{},a.profile());
 await waiting.reply(read());waiting.btn('魅影进化').click();
 assert.equal(waiting.btn('免费进化'),undefined);assert.equal(waiting.requests.length,1);
 trial();const ui=counter('envoy','4','',{},a.profile());await ui.reply(read());
 ui.btn('魅影进化').click();ui.btn('免费进化').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn('免费进化').click();ui.btn('确定').click();
 const q=ui.requests.at(-1).body;assert.equal(q.action,'purple');assert.equal(q.points,undefined);
 for(const change of [r=>r.receipt.points=499,r=>r.receipt.points=501,r=>r.receipt.itemId='10190',
  r=>r.profile.inventory.caps[0][4]='envoy-whistle-v1',r=>r.profile.inventory.caps.push(r.profile.inventory.caps[0]),
  r=>r.receipt.requestId=randomUUID(),r=>r.profile.inventory.caps=[]]){
  const reply=take(q);change(reply);await ui.reply(reply);
  assert.equal(ui.adopted.length,0);ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,q);
 }
 await ui.reply(take(q));assert.equal(count(),1);
 ui.btn('去背包召唤').click();assert.equal(ui.messages.at(-1).destination,hat);
 assert.equal(ui.messages.at(-1).rule,'envoy');
});
