import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {wornPhantom,movementSpeed} from '../server/transport-rules.mjs';
import {dropExpiredRentals} from '../server/quay.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createStore} from '../server/store.mjs';
import counter from './helpers/scene-counter.cjs';

const day=86400000,hat='10190',marker='envoy-whistle-v1';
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
  return {action:'whistle',week,ticket,requestId:randomUUID(),confirmed:true};
 }
 const take=(body=order(),p=a)=>store.envoyAction(p.account,body,p.context);
 const wear=(id=hat)=>store.updateProfile(a.account,{outfit:{hat:id}});
 const count=()=>db.prepare('SELECT COUNT(*) n FROM envoy_whistle_loans').get().n;
 return {...x,a,b,read,order,take,wear,count,trial,extend};
}

test('密使灵哨 · 手动领用，续用只延长一支，日期与体验一致，到期重查不复活',t=>{
 const {a,b,read,trial,order,take,wear,count,extend,now,tick,filename}=setup(t);
 assert.equal(read().envoy.whistle.available,false);
 const early=order();
 assert.throws(()=>take(early),{code:'ENVOY_EXPIRED'});
 trial();trial(b);
 assert.throws(()=>take(early),{code:'ENVOY_CHANGED'});
 a.visit('mouth');b.visit('mouth');
 const first=order(),before=a.profile(),end=now()+day;
 assert.throws(()=>take(first,b),{code:'ENVOY_CHANGED'});
 const paid=take(first);
 assert.equal(paid.receipt.expiresAt,end);assert.equal(paid.receipt.previous,null);
 assert.deepEqual(paid.profile.inventory.caps,[[hat,'灵哨',0,end,marker]]);
 assert.equal(fleaItemDescriptor('caps',paid.profile.inventory.caps[0]),null);
 assert.equal(paid.profile.coins,before.coins);
 assert.deepEqual(paid.profile.outfit,before.outfit);
 assert.equal(movementSpeed(paid.profile),100);
 assert.equal(read().envoy.whistle.available,false);
 assert.deepEqual(take(first).receipt,paid.receipt);
 assert.throws(()=>take(),{code:'ENVOY_TAKEN'});
 assert.throws(()=>take({...first,action:'wage'}),{code:'ENVOY_CONFLICT'});
 assert.throws(()=>take({...first,ticket:'0'.repeat(32)}),{code:'ENVOY_CONFLICT'});
 wear();assert.equal(movementSpeed(a.profile()),260);
 const stale=order();
 extend();
 assert.throws(()=>take(stale),{code:'ENVOY_CHANGED'});
 assert.equal(read().envoy.whistle.available,true);
 assert.equal(read().envoy.whistle.heldUntil,end);
 assert.equal(read().envoy.expiresAt,end+3*day);
 const renew=order(),result=take(renew);
 assert.equal(result.receipt.previous,end);assert.equal(result.receipt.expiresAt,end+3*day);
 assert.equal(count(),2);assert.equal(a.profile().inventory.caps.length,1);
 assert.equal(a.profile().outfit.hat,hat);assert.equal(b.profile().inventory.caps.length,0);
 assert.equal(take(first).receipt.expiresAt,end);
 tick(day);
 const reader=createStore({filename,now});
 try{assert.ok(wornPhantom(reader.getProfile(a.account)));}finally{reader.close();}
 tick(3*day-1);assert.equal(movementSpeed(a.profile()),260);
 tick();assert.equal(movementSpeed(a.profile()),100);
 assert.equal(a.profile().outfit.hat,'default');assert.deepEqual(a.profile().inventory.caps,[]);
 const replay=take(renew);
 assert.equal(replay.replayed,true);assert.equal(replay.envoy.whistle.heldUntil,null);
 assert.equal(replay.receipt.expiresAt,end+3*day);assert.equal(count(),2);
 assert.throws(()=>wear(),{code:'ITEM_NOT_OWNED'});
});

test('密使灵哨 · 不用刮刮码，不覆盖不死光年兑换的一个月魅影，两种到期分别清理',t=>{
 const {a,trial,store,db,take,wear,now,tick}=setup(t);
 trial();a.visit('mouth');take();wear();a.visit('bank');
 for(const [i,chapter] of ['chimes','letter','lens','gate'].entries())
  db.prepare('INSERT INTO lightyear_pages(account,chapter,place) VALUES(?,?,?)').run(a.account,chapter,i+1);
 const read=()=>store.getPhantom(a.account,a.context);
 assert.equal(read().state,'ready');
 const book=store.redeemPhantom(a.account,{ticket:read().ticket,confirm:true},a.context);
 assert.equal(book.profile.inventory.caps.length,2);
 const other=book.profile.inventory.caps.find(row=>row[0]==='10181');
 assert.equal(other[4],'phantom-book-v1');assert.ok(other[3]>now()+day);
 assert.equal(read().worn,false);assert.equal(a.profile().outfit.hat,hat);
 wear('10181');tick(day);
 assert.deepEqual(a.profile().inventory.caps,[other]);assert.equal(a.profile().outfit.hat,'10181');
 assert.ok(wornPhantom(a.profile()));assert.equal(read().state,'active');
 tick(other[3]-now());assert.equal(read().state,'expired');assert.equal(movementSpeed(a.profile()),100);
 const permanent={outfit:{hat},inventory:{caps:[[hat,'旧记录',0,1],['10111','旧灵哨',0,1,marker]]}};
 assert.equal(dropExpiredRentals(permanent,now()),false);assert.equal(wornPhantom(permanent),false);
});

test('密使灵哨 · 不能自填期限、改编号、忽略确认、跨会话领取，收据和库存同进退',async t=>{
 const g=setup(t),{a,b,order,take,trial,db,store,count}=g;
 const request=await activityApi(t,g),post=(p,cmd)=>request(p,'envoy/action',cmd);
 trial();a.visit('mouth');const body=order();
 assert.equal((await post(null,body)).status,401);
 for(const change of [{confirmed:false},{price:0},{itemId:'10181'},{owner:b.account},{expiresAt:9},{purchase:true}])
  assert.equal((await post(a,{...body,...change})).code,'ENVOY_FORM');
 assert.throws(()=>store.envoyAction(a.account,body,b.context),{code:'ENVOY_ROOM'});
 a.visit('mouth',2);assert.throws(()=>take(body),{code:'ENVOY_CHANGED'});a.visit('mouth');
 const before=a.profile();
 db.exec("CREATE TRIGGER reject_write BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop'); END;");
 assert.throws(()=>take(body),/stop/);assert.equal(count(),0);assert.deepEqual(a.profile(),before);
 db.exec('DROP TRIGGER reject_write');
 const first=await post(a,body);
 assert.equal(first.status,200);assert.equal(first.replayed,false);
 const again=await post(a,body);assert.equal(again.replayed,true);assert.deepEqual(again.receipt,first.receipt);
 assert.equal(count(),1);assert.equal(a.profile().coins,before.coins);
});

test('密使灵哨 · 取消不领，错单、错人、缺背包或过期回执不宣称新领成功，核对后只定位本人盒帽',async t=>{
 const {a,trial,read,take,count}=setup(t);
 trial();a.visit('mouth');
 const ui=counter('envoy','mouth','',{},a.profile());
 await ui.reply(read());ui.btn('密使灵哨').click();ui.btn('免费领用').click();ui.btn('再想想').click();
 assert.equal(ui.requests.length,1);
 ui.btn('免费领用').click();ui.btn('确定').click();
 const req=ui.requests.at(-1).body;
 assert.equal(req.action,'whistle');
 for(const mutate of [r=>r.receipt.account='wrong',r=>r.receipt.itemId='10181',r=>r.profile.inventory.caps=[],
   r=>r.receipt.expiresAt=r.receipt.claimedAt,r=>r.receipt.requestId=randomUUID()]){
  const response=take(req);mutate(response);await ui.reply(response);
  assert.equal(ui.adopted.length,0);ui.btn('核对收据').click();
  assert.deepEqual(ui.requests.at(-1).body,req);
 }
 await ui.reply(take(req));assert.equal(count(),1);
 assert.equal(ui.owner.inventory.caps[0][0],hat);
 ui.btn('去背包召唤').click();assert.equal(ui.messages.at(-1).destination,hat);
 assert.equal(ui.messages.at(-1).rule,'envoy');
});

test('龙嘴灵哨 · 首领核对本人实景，不能从丛林领或带票离场，已领的收据可异地重查',t=>{
 const {a,trial,read,take,order,count,extend}=setup(t);
 trial();
 for(const scene of ['4','matou','dada','beach','dinosaur','forest','bank']){
  a.visit(scene);
  assert.equal(read().envoy.whistle.available,false);
  assert.throws(()=>take(),{code:'ENVOY_MOUTH'});
 }
 a.visit('mouth');
 const body=order();
 assert.equal(read().envoy.whistle.available,true);
 a.visit('forest');assert.throws(()=>take(body),{code:'ENVOY_CHANGED'});
 assert.equal(count(),0);
 a.visit('mouth');const {receipt}=take();
 a.visit('1');assert.equal(take({action:'whistle',confirmed:true,requestId:receipt.requestId,
   ticket:receipt.ticket,week:receipt.week}).replayed,true);
 assert.equal(count(),1);
 extend();assert.equal(read().envoy.whistle.available,true);
 assert.equal(take().receipt.previous,receipt.expiresAt);
 assert.equal(a.profile().inventory.caps.length,1);
});

test('龙嘴灵哨 · 引路只走当前一段，船上不引路，龙嘴对话才显示确认领取',async t=>{
 const {a,trial,read,count}=setup(t);
 trial();
 for(const [scene,button] of [['1','去城东码头'],['4','去城东码头'],['matou','查看哒哒号'],
   ['dada',null],['beach','进入恐龙岛'],['dinosaur','去沉睡器'],['forest','登上龙嘴'],['mouth','免费领用']]){
  a.visit(scene);
  const ui=counter('envoy',scene,'#whistle',{},a.profile());
  await ui.reply(read());
  assert.equal(!!ui.btn('免费领用'),scene==='mouth',scene);
  if(scene==='mouth')continue;
  if(button){
   ui.btn(button).click();
   assert.equal(ui.messages.at(-1).destination,'island');
   assert.equal(ui.messages.at(-1).rule,'envoy');
  }else assert.equal(ui.btn('去城东码头'),undefined);
  assert.equal(ui.requests.length,1);
 }
 assert.equal(count(),0);
});

test('隐身斗篷 · 同一体验只发一件，续用复用原件，不给移速或骑乘，和灵哨各自到期',t=>{
 const {a,b,read,take,trial,wear,order,extend,now,tick,count,filename}=setup(t);
 const cape=()=>({...order(),action:'cloak'});
 assert.equal(read().envoy.cloak.available,false);
 assert.throws(()=>take(cape()),{code:'ENVOY_EXPIRED'});
 trial();trial(b);
 assert.equal(read().envoy.cloak.available,true);
 assert.equal(read().envoy.whistle.available,false);
 const body=cape(),end=now()+day,before=a.profile();
 assert.throws(()=>take(body,b),{code:'ENVOY_CHANGED'});
 const first=take(body);
 assert.equal(first.receipt.previous,null);
 const row=['10080','隐身斗篷',0,end,'envoy-cloak-v1'];
 assert.deepEqual(first.profile.inventory.caps,[row]);
 assert.equal(first.profile.coins,before.coins);
 assert.deepEqual(first.profile.outfit,before.outfit);
 assert.equal(first.envoy.cloak.heldUntil,end);
 assert.equal(fleaItemDescriptor('caps',row),null);
 assert.equal(count(),0);
 assert.deepEqual(take(body).receipt,first.receipt);
 assert.throws(()=>take(cape()),{code:'ENVOY_TAKEN'});
 for(const action of ['wage','warrior','whistle'])
  assert.throws(()=>take({...body,action}),{code:'ENVOY_CONFLICT'});
 a.visit('mouth');const sound=order();take(sound);assert.equal(count(),1);
 assert.throws(()=>take({...sound,action:'cloak'}),{code:'ENVOY_CONFLICT'});
 wear('10080');assert.equal(movementSpeed(a.profile()),100);assert.equal(wornPhantom(a.profile()),false);
 const stale=cape();extend();assert.throws(()=>take(stale),{code:'ENVOY_CHANGED'});
 const request=cape(),renew=take(request);
 assert.equal(renew.receipt.previous,end);assert.equal(renew.receipt.expiresAt,end+3*day);
 assert.equal(renew.profile.inventory.caps.length,2);assert.equal(renew.profile.outfit.hat,'10080');
 assert.equal(renew.envoy.whistle.heldUntil,end);assert.equal(take(body).receipt.expiresAt,end);
 tick(day);assert.equal(a.profile().inventory.caps.length,1);
 const reader=createStore({filename,now});
 try{
  const live=reader.getProfile(a.account);
  assert.equal(live.outfit.hat,'10080');assert.equal(live.inventory.caps[0][3],end+3*day);
  assert.equal(reader.getProfile(b.account).inventory.caps.length,0);
 }finally{reader.close();}
 tick(3*day-1);assert.equal(a.profile().outfit.hat,'10080');
 tick();assert.deepEqual(a.profile().inventory.caps,[]);assert.equal(a.profile().outfit.hat,'default');
 const replay=take(request);assert.ok(replay.replayed);assert.equal(replay.envoy.cloak.heldUntil,null);
 assert.throws(()=>wear('10080'),{code:'ITEM_NOT_OWNED'});
 const old={outfit:{hat:'10080'},inventory:{caps:[['10080','旧斗篷',0,1],['10190','旧灵哨',0,1,'envoy-cloak-v1']]}};
 assert.equal(dropExpiredRentals(old,now()),false);
});

test('隐身斗篷 · 当前会话确认，切站、伪填期限和错单无效，收据入库失败可原单再试',async t=>{
 const g=setup(t),{a,b,order,trial,db,store}=g;
 const request=await activityApi(t,g),post=(p,cmd)=>request(p,'envoy/action',cmd);
 trial();const body={...order(),action:'cloak'};
 assert.equal((await post(null,body)).status,401);
 for(const change of [{confirmed:false},{price:0},{itemId:'10080'},{owner:b.account},{expiresAt:1}])
  assert.equal((await post(a,{...body,...change})).code,'ENVOY_FORM');
 assert.throws(()=>store.envoyAction(a.account,body,b.context),{code:'ENVOY_ROOM'});
 a.visit('4',2);assert.equal((await post(a,body)).code,'ENVOY_CHANGED');a.visit('4');
 const before=a.profile(),count=()=>db.prepare('SELECT COUNT(*) n FROM envoy_cloak_loans').get().n;
 db.exec("CREATE TRIGGER no_cloak BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'stop'); END;");
 assert.throws(()=>g.take(body),/stop/);assert.equal(count(),0);assert.deepEqual(a.profile(),before);
 db.exec('DROP TRIGGER no_cloak');
 const first=await post(a,body),again=await post(a,body);
 assert.equal(first.replayed,false);assert.equal(again.replayed,true);assert.equal(count(),1);
 assert.deepEqual(first.receipt,again.receipt);
});

test('隐身斗篷 · 取消不领，混入灵哨、过期时间或缺少背包均须再核对，定位密使盒帽',async t=>{
 const {a,trial,read,take}=setup(t);trial();
 const ui=counter('envoy','4','',{},a.profile());
 await ui.reply(read());ui.btn('隐身斗篷').click();ui.btn('免费领用').click();ui.btn('再想想').click();
 assert.equal(ui.requests.length,1);
 ui.btn('免费领用').click();ui.btn('确定').click();
 const body=ui.requests.at(-1).body;assert.equal(body.action,'cloak');
 for(const mutate of [x=>x.receipt.action='whistle',x=>x.receipt.name='灵哨',x=>x.receipt.itemId=hat,
   x=>x.profile.inventory.caps[0][4]='envoy-whistle-v1',x=>x.receipt.account='wrong',
   x=>x.envoy.cloak.heldUntil++,x=>x.receipt.expiresAt=x.receipt.claimedAt,x=>x.receipt.requestId=randomUUID()]){
  const result=take(body);mutate(result);await ui.reply(result);
  assert.equal(ui.adopted.length,0);ui.btn('核对收据').click();assert.deepEqual(ui.requests.at(-1).body,body);
 }
 await ui.reply(take(body));assert.equal(ui.owner.inventory.caps[0][0],'10080');
 ui.btn('去背包穿戴').click();assert.equal(ui.messages.at(-1).destination,'10080');
 assert.equal(ui.messages.at(-1).rule,'envoy');
});
