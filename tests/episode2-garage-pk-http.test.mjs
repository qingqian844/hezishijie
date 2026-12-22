import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,plain} from './helpers/garage-pk-http-fixture.mjs';

// Formal server, SQLite, Cookie sessions, authenticated WS presence and formal
// growth/PK scripts. Only prior mission history/level, DOM, delivery and the
// optional private server clock are fixture adapters. No business result or
// receipt is manufactured; the natural test never accelerates its clock.
// HTTP/WS/VM evidence does not establish browser or visual acceptance.
const post={method:'POST'};
const failed=(response,status,code)=>{assert.equal(response.status,status,response.data.message);assert.equal(response.data.code,code);};
const writes=client=>client.requests.filter(row=>row.options.method==='POST');
const baseline=f=>[f.business(f.a),f.business(f.b)];
function noCompletion(f,id){const rows=f.counts(id);assert.equal(rows.completions.length,0);assert.equal(rows.missionReceipts.length,0);assert.equal(rows.locks,0);}
async function progressed(f){for(const user of [f.a,f.b]){const value=await f.ok(user,'/api/missions');assert.equal(value.missions.active.id,'1010');assert.equal(value.missions.active.step,3);assert.equal(value.missions.active.status,'active');assert.equal(value.missions.active.requirements[0].point,'carMake_1');failed(await f.api(user,'/api/missions/action',{...post,body:{action:'claim',missionId:'1010'}}),409,'MISSION_INCOMPLETE');}}
async function choose(f,client){await client.drain();await client.e.garage.open();await client.drain();assert.equal(client.e.garage.state.owner.account,f.b.account);assert.equal(client.e.garage.state.readOnly,true);client.e.garage.openCarDetails(f.car(f.b).instanceId);assert.equal(client.e.button('训练').disabled,true);client.e.button('赛车PK').click();await client.drain();assert.equal(client.e.api.visible,true);assert.equal(client.e.button('发起赛车PK').disabled,false);}
async function clientStart(f,a,b){await choose(f,a);a.e.button('发起赛车PK').click();await a.drain();await b.e.api.refresh();await b.drain();b.e.get('#garagePKNotification').click();await b.drain();b.e.button('接受邀请').click();await b.drain();await a.e.api.refresh();await a.drain();assert.equal(a.e.api.pk.status,'active');return a.e.api.pk;}

test('public local-rule catalog and authenticated PK routes reject query, Origin and forged actor/result fields',async t=>{
 const f=await fixture(t,{third:true});await f.ready();const before=baseline(f);
 const catalog=await f.api(null,'/api/garage/pk/catalog');assert.equal(catalog.status,200);assert.equal(catalog.data.rules.version,'local-friend-pk-v1');assert.equal(catalog.data.rules.provenance,'local-rebuilt');assert.equal(catalog.data.rules.countdownMs,3000);assert.deepEqual(catalog.data.rules.fee,{coins:0,energy:0});assert.equal(catalog.data.rules.reward,null);
 failed(await f.api(null,'/api/garage/pk'),401,'AUTH_REQUIRED');
 for(const path of ['/api/garage/pk?account='+f.b.account,'/api/garage/pk?pkId=fake-old-pk','/api/garage/pk/catalog?owner='+f.b.account])failed(await f.api(f.a,path),400,'UNKNOWN_FIELD');
 const body=await f.inviteBody();failed(await f.api(f.a,'/api/garage/pk/action?owner='+f.b.account,{...post,body}),400,'UNKNOWN_FIELD');
 failed(await f.api(f.a,'/api/garage/pk/action',{...post,body,headers:{Origin:'http://example.invalid'}}),403,'ORIGIN_REJECTED');
 for(const extra of [{actor:f.b.account},{result:{winner:f.a.account}},{server:1,scene:'garage'},{price:0},{success:true}])failed(await f.action(f.a,{...body,...extra}),400,'GARAGE_PK_FIELDS');
 failed(await f.action(f.a,{action:'finish',pkId:'fake-pk-session',requestId:'fake-pk-finish',expectedVersion:0}),400,'GARAGE_PK_ACTION');
 assert.deepEqual((await f.state(f.c)).garagePk.history,[]);assert.equal(f.inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM garage_pk_sessions').get().n),0);assert.deepEqual(baseline(f),before);await f.noProgress();
});

test('actual friendship, authenticated same-owner same-server WS room and two real owned instances are prerequisites',async t=>{
 const f=await fixture(t,{third:true});await f.starter(f.a);await f.starter(f.b);
 const body=await f.inviteBody();failed(await f.action(f.a,body),403,'GARAGE_PK_FRIEND_REQUIRED');
 await f.friends();failed(await f.action(f.a,body),409,'GARAGE_PK_OFFLINE');
 const wa=await f.connect(f.a),wb=await f.connect(f.b);await wa.join(f.a.account);await wb.join(f.b.account);failed(await f.action(f.a,body),409,'GARAGE_PK_SCOPE');
 await f.ok(f.a,'/api/friends/visit?scene=garage&owner='+f.b.account);await wa.join(f.b.account);await wb.join(f.b.account,2);failed(await f.action(f.a,body),409,'GARAGE_PK_SCOPE');
 await wb.join(f.b.account);failed(await f.action(f.a,{...body,garageOwner:f.a.account}),400,'GARAGE_PK_SELF');
 failed(await f.action(f.a,{...body,ownCarInstanceId:f.car(f.b).instanceId}),404,'GARAGE_CAR_NOT_OWNED');
 failed(await f.action(f.a,{...body,opponentCarInstanceId:'obsolete-owned-car-instance'}),404,'GARAGE_CAR_NOT_OWNED');
 failed(await f.action(f.a,{...body,garageOwner:f.c.account}),403,'GARAGE_PK_FRIEND_REQUIRED');
 const accepted=await f.action(f.a,body);assert.equal(accepted.status,200);assert.equal(accepted.data.pk.status,'pending');assert.equal(f.counts(accepted.data.pk.pkId).locks,2);assert.equal(accepted.data.pk.racers.length,0);
});

test('natural server countdown/race completes without polling or client finish, with exactly two private receipts and current carPK steps', {timeout:50000},async t=>{
 const f=await fixture(t,{natural:true});const {wa,wb}=await f.ready();const before=baseline(f),start=Date.now();
 const invited=await f.invite(),accepted=await f.accept(invited.data.pk),pk=accepted.data.pk;
 assert.equal(pk.status,'active');assert.equal(pk.phase,'countdown');assert.equal(pk.startsAt-pk.acceptedAt,3000);assert.equal(pk.readyAt-pk.startsAt,Math.max(...pk.racers.map(row=>row.durationMs)));assert.ok(pk.readyAt-pk.startsAt>=29000&&pk.readyAt-pk.startsAt<=31000);assert.equal(pk.racers.length,2);assert.deepEqual(pk.racers.map(row=>row.car.instanceId),[f.car(f.a).instanceId,f.car(f.b).instanceId]);
 assert.equal(f.counts(pk.pkId).completions.length,0);await f.noProgress();
 // Notification predicates inspect SQLite before any finishing GET: the
 // production 100 ms sweep must have committed both completion rows first.
 const timeout=pk.readyAt-Date.now()+5000;
 await Promise.all([wa.wait('garage-pk-updated',packet=>packet.account===f.a.account&&f.counts(pk.pkId).completions.length===2,{from:wa.log.length,timeout}),wb.wait('garage-pk-updated',packet=>packet.account===f.b.account&&f.counts(pk.pkId).completions.length===2,{from:wb.log.length,timeout})]);
 const elapsed=Date.now()-start;assert.ok(elapsed>=33000,'natural timing must really elapse');
 const a=await f.state(f.a),b=await f.state(f.b),completed=a.garagePk.history.find(row=>row.pkId===pk.pkId),peer=b.garagePk.history.find(row=>row.pkId===pk.pkId);
 assert.equal(a.profile.account,f.a.account);assert.equal(b.profile.account,f.b.account);assert.equal(a.garagePk.current,null);assert.equal(b.garagePk.current,null);assert.equal(completed.status,'completed');assert.equal(completed.endReason,'automatic-finish');assert.equal(completed.result.draw,true);assert.equal(completed.result.winner,null);assert.ok(completed.result.placements.every(row=>row.outcome==='draw'&&row.place===1));
 assert.equal(completed.receipt.account,f.a.account);assert.equal(peer.receipt.account,f.b.account);assert.notEqual(completed.receipt.id,peer.receipt.id);assert.deepEqual(completed.fee,{coins:0,energy:0});assert.equal(completed.reward,null);
 const rows=f.counts(pk.pkId);assert.equal(rows.sessions,1);assert.equal(rows.locks,0);assert.equal(rows.completions.length,2);assert.equal(new Set(rows.completions.map(row=>row.receipt_id)).size,2);assert.equal(rows.missionReceipts.length,2);assert.ok(rows.missionReceipts.every(row=>row.kind==='carPk'));assert.deepEqual(baseline(f),before);await progressed(f);
 for(let n=0;n<3;n++){await f.state(f.a);await f.state(f.b);}assert.deepEqual(f.counts(pk.pkId),rows);
 t.diagnostic('Natural actual timing: '+elapsed+' ms; automatic sweep committed two completions before either finishing GET.');
});

test('real training changes the frozen winner/loser; both participate and completed SQLite receipts survive restart without reroll',async t=>{
 const f=await fixture(t);await f.ready();
 for(let n=0;n<5;n++){await f.ok(f.a,'/api/garage/action',{...post,body:{action:'buySupply',kind:'wrenches',quantity:15}});const training=await f.ok(f.a,'/api/garage/action',{...post,body:{action:'train',instanceId:f.car(f.a).instanceId,mode:'basic'}});f.advance(60000);await f.ok(f.a,'/api/garage/action',{...post,body:{action:'finishTraining',trainingId:training.training.trainingId}});}
 const before=baseline(f),invited=await f.invite(),accepted=await f.accept(invited.data.pk),pk=accepted.data.pk;assert.ok(pk.racers[0].car.level>pk.racers[1].car.level);assert.ok(pk.racers[0].durationMs<pk.racers[1].durationMs);f.finish(pk);
 const a=await f.state(f.a),b=await f.state(f.b);assert.equal(a.garagePk.history[0].result.winner,f.a.account);assert.equal(a.garagePk.history[0].receipt.outcome,'won');assert.equal(b.garagePk.history[0].receipt.outcome,'lost');assert.deepEqual(baseline(f),before);await progressed(f);
 const rows=f.counts(pk.pkId),result=plain(a.garagePk.history[0].result);await f.restart();const reopened=await f.state(f.a),peer=await f.state(f.b);assert.deepEqual(reopened.garagePk.history[0].result,result);assert.deepEqual(peer.garagePk.history[0].result,result);assert.deepEqual(f.counts(pk.pkId),rows);assert.deepEqual(baseline(f),before);
});

test('requestId replay, stale-version conflict, concurrent acceptance and concurrent finishing GETs settle one session only',async t=>{
 const f=await fixture(t,{third:true});await f.ready();const invited=await f.invite(),id=invited.data.pk.pkId;
 const replay=await f.action(f.a,invited.body);assert.equal(replay.status,200);assert.equal(replay.data.replayed,true);assert.equal(replay.data.pk.pkId,id);failed(await f.action(f.a,{...invited.body,expectedVersion:invited.body.expectedVersion+1}),409,'GARAGE_PK_REQUEST_CONFLICT');
 failed(await f.action(f.a,await f.command(f.a,'accept',id)),403,'GARAGE_PK_RECIPIENT');failed(await f.action(f.c,await f.command(f.c,'accept',id)),404,'GARAGE_PK_NOT_FOUND');assert.deepEqual((await f.state(f.c)).garagePk.history,[]);
 const body=await f.command(f.b,'accept',id),accepted=await Promise.all([f.action(f.b,body),f.action(f.b,body)]);assert.ok(accepted.every(row=>row.status===200));assert.deepEqual(accepted.map(row=>row.data.replayed).sort(),[false,true]);assert.equal(f.counts(id).sessions,1);assert.equal(f.counts(id).locks,2);
 failed(await f.action(f.a,{action:'cancel',pkId:id,requestId:'stale-current-version',expectedVersion:0}),409,'GARAGE_PK_STALE');f.finish(accepted[0].data.pk);await Promise.all([f.state(f.a),f.state(f.b),f.state(f.a),f.state(f.b)]);const rows=f.counts(id);assert.equal(rows.completions.length,2);assert.equal(rows.missionReceipts.length,2);assert.equal(rows.locks,0);
 const completedReplay=await f.action(f.b,body);assert.equal(completedReplay.status,200);assert.equal(completedReplay.data.replayed,true);assert.equal(completedReplay.data.pk.status,'completed');assert.deepEqual(f.counts(id),rows);await progressed(f);
});

test('both pending and active PK lock each participant against car selection, training and solo races without consuming resources',async t=>{
 const f=await fixture(t);await f.ready();const before=baseline(f),invited=await f.invite();
 async function locked(){for(const user of [f.a,f.b])for(const action of ['selectCar','train','startRace']){const body={action,instanceId:f.car(user).instanceId,...(action==='train'?{mode:'basic'}:action==='startRace'?{mode:'solo'}:{})};failed(await f.api(user,'/api/garage/action',{...post,body}),409,'GARAGE_PK_BUSY');}}
 await locked();await f.accept(invited.data.pk);await locked();assert.deepEqual(baseline(f),before);assert.equal(f.counts(invited.data.pk.pkId).locks,2);
 const cancelled=await f.action(f.b,await f.command(f.b,'cancel',invited.data.pk.pkId));assert.equal(cancelled.status,200);assert.equal(cancelled.data.pk.status,'cancelled');noCompletion(f,invited.data.pk.pkId);await f.noProgress();
 await f.ok(f.a,'/api/garage/action',{...post,body:{action:'selectCar',instanceId:f.car(f.a).instanceId}});
});

test('reject, pending cancel, active cancel and natural invite expiry release locks without task receipts',async t=>{
 const f=await fixture(t);await f.ready();const before=baseline(f);
 for(const phase of ['reject','pending-cancel','active-cancel','expire']){const invited=await f.invite(),id=invited.data.pk.pkId;let ended;
  if(phase==='expire'){f.advance(60000);ended=await f.terminal(id);assert.equal(ended.status,'expired');assert.equal(ended.endReason,'invite-timeout');}
  else{if(phase==='active-cancel')await f.accept(invited.data.pk);const command=phase==='reject'?'reject':'cancel',user=phase==='pending-cancel'?f.a:f.b;const result=await f.action(user,await f.command(user,command,id));assert.equal(result.status,200);ended=result.data.pk;assert.equal(ended.status,phase==='reject'?'rejected':'cancelled');}
  assert.equal(ended.receipt,null);assert.equal(ended.result,null);noCompletion(f,id);await f.noProgress();
 }
 assert.deepEqual(baseline(f),before);
});

for(const boundary of ['disconnect','logout','remove-friend','host-block','visitor-block','owner-left'])test('active race loses authority at '+boundary+' and cannot complete or advance either task',async t=>{
 const f=await fixture(t);const {wa,wb}=await f.ready(),before=baseline(f),invited=await f.invite(),accepted=await f.accept(invited.data.pk),id=accepted.data.pk.pkId;
 if(boundary==='disconnect'){const closed=new Promise(resolve=>wb.ws.once('close',resolve));wb.ws.terminate();await closed;}
 else if(boundary==='logout'){const closed=new Promise(resolve=>wb.ws.once('close',(code)=>resolve(code)));await f.ok(f.b,'/api/logout',{...post,body:{}});assert.equal(await closed,4001);failed(await f.api(f.b,'/api/garage/pk'),401,'AUTH_REQUIRED');failed(await f.action(f.b,await f.command(f.a,'accept',id)),401,'AUTH_REQUIRED');}
 else if(boundary==='remove-friend')await f.ok(f.a,'/api/friends/remove',{...post,body:{target:f.b.account}});
 else if(boundary==='host-block'||boundary==='visitor-block'){const actor=boundary==='host-block'?f.b:f.a,target=actor===f.a?f.b:f.a;await f.ok(actor,'/api/friends/block',{...post,body:{target:target.account}});}
 else await wa.join(f.a.account);
 const ended=await f.terminal(id);assert.ok(['cancelled','disconnected'].includes(ended.status));assert.equal(ended.receipt,null);assert.equal(ended.result,null);f.finish(accepted.data.pk);noCompletion(f,id);
 for(const user of boundary==='logout'?[f.a]:[f.a,f.b]){const missions=await f.ok(user,'/api/missions');assert.equal(missions.missions.active.step,2);assert.equal(missions.missions.active.requirements[0].current,0);}
 assert.deepEqual(baseline(f),before);
});

test('restarting an accepted live session with no live authenticated WS presence aborts persisted PK instead of manufacturing completion',async t=>{
 const f=await fixture(t);await f.ready();const invited=await f.invite(),accepted=await f.accept(invited.data.pk),pk=accepted.data.pk,before=baseline(f);await f.restart();f.finish(pk);const ended=await f.terminal(pk.pkId);assert.equal(ended.status,'disconnected');assert.equal(ended.endReason,'participant-offline');noCompletion(f,pk.pkId);assert.deepEqual(baseline(f),before);await f.noProgress();
});

test('formal two-client garage detail buttons use real Cookie invite/accept and server snapshots for two cars, countdown and private results',async t=>{
 const f=await fixture(t);const {wa,wb}=await f.ready(),before=baseline(f),a=f.client(f.a),b=f.client(f.b);const pk=await clientStart(f,a,b);
 assert.deepEqual(Object.keys(writes(a)[0].options.body).sort(),['action','expectedVersion','garageOwner','ownCarInstanceId','opponentCarInstanceId','requestId'].sort());assert.equal(writes(a)[0].account,f.a.account);assert.equal(writes(a)[0].options.body.ownCarInstanceId,f.car(f.a).instanceId);assert.equal(writes(a)[0].options.body.opponentCarInstanceId,f.car(f.b).instanceId);assert.equal(writes(b)[0].options.body.action,'accept');
 for(const client of [a,b]){assert.equal(client.e.get('.garage-pk-countdown').textContent,'3');const cars=client.e.context.document.body.querySelectorAll('.garage-pk-racer');assert.equal(cars.length,2);assert.deepEqual(cars.map(row=>row.dataset.account).sort(),[f.a.account,f.b.account].sort());assert.equal(client.e.context.document.body.querySelectorAll('.garage-pk-racer-image').length,2);assert.equal(client.e.get('.garage-demo-bubble'),null);}
 f.advance(1000);a.e.advance(0);b.e.advance(0);assert.equal(a.e.get('.garage-pk-countdown').textContent,'2');assert.equal(b.e.get('.garage-pk-countdown').textContent,'2');f.advance(2000);a.e.advance(0);b.e.advance(0);assert.equal(a.e.get('.garage-pk-countdown').hidden,true);await a.drain();await b.drain();
 const fromA=wa.log.length,fromB=wb.log.length;f.finish(pk);const updates=await Promise.all([wa.wait('garage-pk-updated',p=>p.account===f.a.account,{from:fromA}),wb.wait('garage-pk-updated',p=>p.account===f.b.account,{from:fromB})]);
 // This adapter forwards actual packets; local-online's event bridge is tested
 // in its separate regression suite, not replaced/claimed as executed here.
 a.e.dispatch('box:garage-pk',updates[0]);b.e.dispatch('box:garage-pk',updates[1]);await a.drain();await b.drain();
 for(const [index,client] of [a,b].entries()){assert.equal(client.e.api.pk.status,'completed');assert.equal(client.e.get('.garage-pk-result').dataset.outcome,'draw');assert.equal(client.e.api.pk.receipt.account,index?f.b.account:f.a.account);assert.equal(client.e.get('.garage-pk-participated').textContent,'参与完成');assert.doesNotMatch(client.e.get('.garage-pk-result').textContent,/1000|能量|奖励/);assert.ok(writes(client).every(row=>['invite','accept'].includes(row.options.body.action)));}
 assert.notEqual(a.e.api.pk.receipt.id,b.e.api.pk.receipt.id);assert.equal(writes(a).length+writes(b).length,2);assert.deepEqual(baseline(f),before);await progressed(f);a.e.button('返回车库').click();await a.drain();assert.equal(a.e.api.visible,false);assert.equal(a.e.garage.state.owner.account,f.b.account);
});

test('a committed invite arriving after owner/account changes cannot reopen the old view or send from detached buttons',async t=>{
 const f=await fixture(t,{third:true});await f.ready();const a=f.client(f.a);await choose(f,a);const staleInvite=a.e.button('发起赛车PK');a.hold();staleInvite.click();const pending=writes(a).at(-1);await pending.ready;assert.equal(pending.result.status,200);assert.equal(pending.result.data.pk.status,'pending');
 a.owner(f.a.account);a.account(f.c);assert.equal(a.e.api.visible,false);assert.equal(a.e.profile.account,f.c.account);await pending.deliver();assert.equal(a.e.api.visible,false);assert.equal(a.e.profile.account,f.c.account);assert.equal(a.e.get('#garagePKLayer'),null);staleInvite.click();assert.equal(writes(a).length,1);a.hold(false);for(const row of a.requests.filter(row=>row.held&&!row.delivered))await row.deliver();await a.drain();assert.equal(a.e.profile.account,f.c.account);assert.equal(a.e.api.visible,false);assert.equal(a.e.get('#garagePKNotification'),null);
 assert.equal(f.counts(pending.result.data.pk.pkId).completions.length,0);await f.noProgress();
});

test('held real old-owner GET is discarded when scope returns to the same owner; obsolete controls cannot POST',async t=>{
 const f=await fixture(t);await f.ready();const a=f.client(f.a);await choose(f,a);a.e.button('发起赛车PK').click();await a.drain();const pk=a.e.api.pk,oldCancel=a.e.button('取消邀请');a.hold();const pending=a.e.api.refresh(),old=a.requests.at(-1);await old.ready;assert.equal(old.result.data.garagePk.current.pkId,pk.pkId);
 a.owner(f.a.account);a.owner(f.b.account);a.hold(false);await old.deliver();await pending;for(const row of a.requests.filter(row=>row.held&&!row.delivered))await row.deliver();await a.drain();assert.equal(a.e.api.visible,false);assert.equal(a.e.get('#garagePKLayer'),null);oldCancel.click();assert.equal(writes(a).length,1);assert.equal((await f.state(f.a)).garagePk.current.status,'pending');
});

test('held completed response cannot replace a newer real invitation or resurrect its old result',async t=>{
 const f=await fixture(t);await f.ready();const a=f.client(f.a),b=f.client(f.b),first=await clientStart(f,a,b);f.finish(first);a.hold();const read=a.e.api.refresh(),old=a.requests.at(-1);await old.ready;assert.equal(old.result.data.garagePk.history[0].status,'completed');a.e.api.close();a.hold(false);await a.e.api.refresh();await a.drain();await choose(f,a);a.e.button('发起赛车PK').click();await a.drain();const second=a.e.api.pk;assert.notEqual(second.pkId,first.pkId);assert.equal(second.status,'pending');await old.deliver();await read;assert.equal(a.e.api.pk.pkId,second.pkId);assert.equal(a.e.api.pk.status,'pending');assert.equal(a.e.get('.garage-pk-result'),null);assert.equal(f.counts(first.pkId).completions.length,2);assert.equal(f.counts(second.pkId).completions.length,0);
});

test('声望赛 · 双账号确认与完赛并发重读，挑战人付费一次，访客不见他人声望',async t=>{
 const f=await fixture(t,{third:true});await f.ready();
 const get=async user=>(await f.ok(user,'/api/garage')).garage;
 const body={...await f.inviteBody(),contest:true};
 const prior=await get(f.a);
 for(const patch of [{contest:1},{contest:false},{wrenches:0},{reward:30},{energy:150},{reputation:1}])
  failed(await f.action(f.a,{...body,...patch}),400,'GARAGE_PK_FIELDS');
 const invitation=await f.action(f.a,body),pk=invitation.data.pk;
 assert.equal(invitation.status,200);assert.equal(pk.contest,true);
 assert.equal((await f.action(f.a,body)).data.replayed,true);
 const {contest,...free}=body;
 failed(await f.action(f.a,free),409,'GARAGE_PK_REQUEST_CONFLICT');
 const accept=await f.command(f.b,'accept',pk.pkId);
 failed(await f.action(f.b,accept),409,'GARAGE_PK_TERMS');
 failed(await f.action(f.c,{...await f.command(f.c,'accept',pk.pkId),contest:true}),404,'GARAGE_PK_NOT_FOUND');
 accept.contest=true;
 const both=await Promise.all([f.action(f.b,accept),f.action(f.b,accept)]);
 assert.ok(both.every(r=>r.status===200));assert.equal(both.filter(r=>r.data.replayed).length,1);
 assert.equal((await get(f.a)).wrenches,prior.wrenches);
 f.finish(both[0].data.pk);
 const snapshots=await Promise.all([f.state(f.a),f.state(f.b),f.state(f.a),f.state(f.b)]);
 for(const [i,v] of snapshots.entries()){
  const row=v.garagePk.history[0],own=i%2?f.b:f.a;
  assert.equal(row.receipt.account,own.account);assert.equal(row.receipt.reward.reputation,2);
  assert.equal(row.fee.wrenches,i%2?0:2);
  assert.equal(row.reward.wrenchesLeft,i%2?30:28);assert.equal(row.reward.energyTotal,5015);
 }
 const old=await f.action(f.a,body);
 assert.equal(old.data.pk.status,'completed');assert.equal(old.data.replayed,true);
 assert.equal((await get(f.a)).racingReputation,2);
 assert.equal((await get(f.b)).wrenches,30);assert.equal((await get(f.a)).wrenches,28);
 const visit=await f.ok(f.a,'/api/garage?owner='+f.b.account);assert.equal(visit.garage.racingReputation,undefined);
 assert.equal(f.counts(pk.pkId).completions.length,2);await progressed(f);
});
