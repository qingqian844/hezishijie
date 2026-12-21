import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import garageHarness from './helpers/garage-workshop-client-harness.cjs';

const path='garage/workshop/action';
function setup(t){
 const g=sceneActivity(t),{store,player,actors,tick,db}=g;
 tick(4*86400000);
 function enter(p,owner=p){
  p.visit('garage');
  actors.get(p.account).owner=owner.account;
  store.savePosition(p.account,{scene:'garage',server:1,visitOwner:owner.account});
 }
 const view=p=>store.getGarageWorkshop(p.account).workshop;
 const pay=(p,cmd)=>store.garageWorkshopAction(p.account,cmd,p.context);
 function starter(p){
  enter(p);return store.garageAction(p.account,{action:'claimStarter'}).garage.cars[0].instanceId;
 }
 const host=player('伙伴小蓝','1'),hostCarId=starter(host);
 const shares=()=>view(host).partnerEnergy;
 const claim=()=>({action:'claimPartnerEnergy',shareId:shares().next.shareId,server:1,requestId:randomUUID(),expectedVersion:view(host).version});
 let serial=0;
 function begin(){
  const p=player('车手'+'甲乙丙丁'[serial++],'1');
  const initial=store.getSports(p.account,p.context).sports;
  store.sportsAction(p.account,{action:'join',answers:[0,0,1],ticket:initial.ticket,requestId:randomUUID()},p.context);
  const instanceId=starter(p);
  store.respondFriend(host.account,store.requestFriend(p.account,host.account).request.id,'accept');
  enter(p,host);
  const act={action:'startFriendResearch',recipeId:'local-apple-car',owner:host.account,hostCarId,instanceId,
   server:1,week:initial.happy.now.week,expectedVersion:0,requestId:randomUUID()};
  const {friendResearch}=pay(p,act);
  enter(p);
  const jobId=friendResearch.activeResearch.jobId;
  const finish={action:'finishResearch',requestId:randomUUID(),expectedVersion:1,jobId};
  return {p,finish,run:()=>pay(p,finish)};
 }
 function complete(){
  const x=begin();tick(60000);x.run();return x;
 }
 const snapshot=()=>['garage_partner_energy','garage_workshop_jobs','garage_workshop_completions','garage_workshop_versions',
  'garage_workshop_actions','sports_hearts','garage_state','users','mission_progress','mission_receipts'].map(k=>db.prepare('SELECT * FROM '+k+' ORDER BY rowid').all());
 const energy=()=>store.getGarage(host.account).garage.energy;
 return {...g,host,shares,enter,view,pay,claim,begin,complete,snapshot,energy};
}

test('合作能量 · 实付研发费的三分之一，零头累积，旧收据不多发，合作与积分独立',async t=>{
 const g=setup(t),{host,store,shares,claim,energy,pay}=g,api=await activityApi(t,g);
 const x=g.begin();
 assert.equal(shares(),undefined);
 assert.throws(x.run,{code:'GARAGE_WORKSHOP_NOT_READY'});assert.equal(energy(),5000);
 g.tick(60000);const result=x.run();assert.equal(result.researchCompletion.sports.amount,10);
 assert.equal(x.run().replayed,true);
 g.complete();g.complete();assert.equal(shares().pending,3);
 const added=JSON.stringify(shares());assert.ok(!added.includes(x.p.account)&&!added.includes(x.finish.jobId));
 assert.equal(g.view(x.p).partnerEnergy,undefined);assert.equal(energy(),5000);
 const visitor=store.getGarage(x.p.account,host.account).garage;
 assert.equal(visitor.workshop?.partnerEnergy,undefined);
 assert.equal(visitor.partnerEnergy,undefined);assert.equal(visitor.readOnly,true);assert.equal(visitor.energy,5000);
 assert.ok(!JSON.stringify(visitor).includes(shares().next.shareId));
 const cmd=claim(),responses=await Promise.all([0,1,2].map(()=>api(host,path,cmd)));
 assert.equal(responses.filter(r=>r.replayed).length,2);assert.ok(responses.every(r=>r.status===200));
 const first=responses[0].partnerReceipt;
 for(const r of responses)assert.deepEqual(r.partnerReceipt,first);
 assert.deepEqual([first.fee,first.carry,first.amount,first.remainder,first.before,first.after],[500,0,166,2,5000,5166]);
 assert.equal(shares().pending,2);
 for(const [remainder,amount,total] of [[1,167,5333],[0,167,5500]]){
  const q=claim(),r=pay(host,q);assert.equal(r.garage.energy,total);
  assert.equal(r.partnerReceipt.remainder,remainder);assert.equal(r.partnerReceipt.amount,amount);
 }
 assert.equal(shares().pending,0);assert.equal(shares().next,null);
 assert.equal(store.getGarage(x.p.account).garage.energy,4500);
 const snap=g.snapshot();
 const reopened=createStore({filename:g.filename,now:g.now,getLiveActor:id=>g.actors.get(id)});
 try{
  assert.equal(reopened.getGarageWorkshop(host.account).workshop.partnerEnergy.last.after,5500);
  const replay=reopened.garageWorkshopAction(host.account,cmd,host.context);
  assert.equal(replay.replayed,true);assert.deepEqual(replay.partnerReceipt,first);
  assert.equal(energy(),5500);assert.deepEqual(g.snapshot(),snap);
 }finally{reopened.close();}
});

test('合作能量 · 非本车库、失联、站台变动、重用编号和自报数量都不能收取',async t=>{
 const g=setup(t),{host,actors,pay,snapshot}=g,api=await activityApi(t,g),x=g.complete();
 const body=g.claim(),before=snapshot();
 for(const patch of [{owner:host.account},{jobId:x.finish.jobId},{amount:999},{fee:123},{shareId:1},{server:'1'}])
  assert.equal((await api(host,path,{...body,...patch})).status,400);
 assert.throws(()=>pay(host,{...body,shareId:x.finish.jobId}),{code:'GARAGE_PARTNER_CHANGED'});
 assert.throws(()=>pay(x.p,{...body,expectedVersion:2}),{code:'GARAGE_PARTNER_CHANGED'});
 assert.throws(()=>pay(host,{...body,server:2}),{code:'GARAGE_FRIEND_ROOM'});assert.deepEqual(snapshot(),before);
 for(const patch of [{server:3},{owner:x.p.account},{sessionId:'gone'},{teamId:'moving'}]){
  g.enter(host);Object.assign(actors.get(host.account),patch);assert.throws(()=>pay(host,body),{code:'GARAGE_FRIEND_ROOM'});
 }
 g.enter(host,x.p);assert.throws(()=>pay(host,body),{code:'GARAGE_WORKSHOP_READ_ONLY'});
 g.enter(host);pay(host,body);const after=snapshot();
 assert.throws(()=>pay(host,{...body,shareId:'other'}),{code:'GARAGE_WORKSHOP_REQUEST_CONFLICT'});
 assert.throws(()=>pay(host,{...body,requestId:randomUUID(),expectedVersion:1}),{code:'GARAGE_PARTNER_CHANGED'});
 assert.deepEqual(snapshot(),after);
});

test('合作能量 · 自行研发不发，解除好友仍保留新车，跨周完成有合作份额但不补分',t=>{
 const g=setup(t),{host,pay,store,shares,tick}=g;
 const body=action=>({action,requestId:randomUUID(),expectedVersion:g.view(host).version});
 const job=pay(host,{...body('startResearch'),recipeId:'local-apple-car'}).workshop.activeResearch;
 tick(60000);pay(host,{...body('finishResearch'),jobId:job.jobId});assert.equal(shares(),undefined);
 const left=g.begin();store.removeFriend(left.p.account,host.account);tick(60000);
 assert.equal(left.run().garage.cars.length,2);assert.equal(shares(),undefined);
 const late=g.begin();tick(3*86400000);
 assert.equal(late.run().researchCompletion.noScore,'closed');assert.equal(shares().next.amount,166);
});

test('合作能量 · 能量达到上限及数据库失败保留未领份额，收车写入失败可重试',t=>{
 const g=setup(t),{host,snapshot,db}=g;
 const x=g.begin();g.tick(60000);
 function rollback(command,op,table){
  const before=snapshot();
  db.exec(`CREATE TRIGGER partner_stop AFTER ${op} ON ${table} BEGIN SELECT RAISE(ABORT,'停写'); END;`);
  assert.throws(command,/停写/);db.exec('DROP TRIGGER partner_stop');assert.deepEqual(snapshot(),before);
 }
 rollback(x.run,'INSERT','garage_partner_energy');rollback(x.run,'INSERT','garage_workshop_completions');x.run();
 const body=g.claim(),take=()=>g.pay(host,body);
 for(const [op,name] of [['UPDATE','garage_partner_energy'],['UPDATE','garage_state'],['INSERT','garage_workshop_versions'],
  ['UPDATE','users'],['INSERT','garage_workshop_actions']])rollback(take,op,name);
 function fill(n){
  const row=db.prepare('SELECT data FROM garage_state WHERE account=?').get(host.account);
  db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify({...JSON.parse(row.data),energy:n}),host.account);
 }
 fill(999835);const before=snapshot();assert.throws(take,{code:'GARAGE_RESOURCE_LIMIT'});assert.deepEqual(snapshot(),before);
 fill(999834);assert.equal(take().garage.energy,1000000);assert.equal(g.shares().pending,0);
});

test('合作能量 · 原车库面板可返回，丢回执重读后只确认一笔，不采用错误金额',async t=>{
 const g=setup(t),{host,store}=g;
 g.complete();
 const {createGarageWorkshopHarness,settle}=garageHarness;
 let writes=0;
 const request=(url,options)=>{
  if(url==='/api/garage/workshop')return store.getGarageWorkshop(host.account);
  if(url==='/api/garage/workshop/action'){
   writes++;
   const result=g.pay(host,options.body);
   return {...result,partnerReceipt:{...result.partnerReceipt,amount:5555}};
  }
  if(url==='/api/garage')return store.getGarage(host.account);
  throw Error('未预期的操作 '+url);
 };
 const e=createGarageWorkshopHarness({profile:host.profile(),request,owner:host.account,now:g.now});
 t.after(()=>e.dispatch('pagehide'));
 await e.api.openResearch();await settle();
 e.get('.garage-partner-energy').click();assert.match(e.get('.garage-partner-charge').textContent,/166/);
 e.button('返回研发').click();assert.equal(writes,0);
 e.get('.garage-partner-energy').click();
 const button=e.get('.garage-partner-claim');button.click();button.click();await settle();
 assert.equal(writes,1);assert.equal(e.api.garage.energy,5000);assert.equal(g.energy(),5166);
 assert.match(e.get('.garage-workshop-status').textContent,/核对合作能量/);
 e.button('重新读取').click();await settle();
 assert.equal(e.api.garage.energy,5166);assert.ok(e.get('.garage-partner-claim').disabled);
 assert.match(e.get('.garage-partner-note').textContent,/5000 → 5166/);assert.equal(writes,1);
});

test('合作能量 · 实时会话离开后丢弃延迟领取结果，访客不能从旧面板继续',async t=>{
 const g=setup(t),{host,store}=g,{p}=g.complete();
 let release;
 const request=(url,options)=>{
  if(url==='/api/garage/workshop')return store.getGarageWorkshop(host.account);
  if(url==='/api/garage/workshop/action'){
   const r=g.pay(host,options.body);
   return new Promise(resolve=>{release=()=>resolve(r);});
  }
  return store.getGarage(host.account);
 };
 const {createGarageWorkshopHarness,settle}=garageHarness;
 const e=createGarageWorkshopHarness({profile:host.profile(),request,owner:host.account,now:g.now});
 t.after(()=>e.dispatch('pagehide'));
 await e.api.openResearch();await settle();
 e.get('.garage-partner-energy').click();
 const old=e.get('.garage-partner-claim');old.click();await settle();
 g.enter(host,p);e.setOwner(p.account);release();await settle();old.click();
 assert.equal(e.api.visible,false);assert.equal(e.api.state,null);assert.equal(g.energy(),5166);
 assert.equal(await e.api.openResearch(),false);
});
