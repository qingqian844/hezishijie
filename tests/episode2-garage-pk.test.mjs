import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {join,resolve,sep} from 'node:path';
import {createStore} from '../server/store.mjs';
import {MISSIONS,CITIZEN_LEVEL_XP} from '../server/mission-catalog.mjs';
const tables=['users','garage_state','garage_pk_sessions','garage_pk_locks','garage_pk_actions','garage_pk_completions','garage_pk_versions','mission_progress','mission_receipts'];
function fixture(t){
 const root=resolve('work/test-databases');mkdirSync(root,{recursive:true});const directory=mkdtempSync(join(root,'garage-pk-')),filename=join(directory,'world.sqlite');
 let time=2000000000000,serial=9140000,nonce=0,store;const presence=new Map(),notifications=[],extraStores=[];
 const open=()=>store=createStore({filename,now:()=>time,accountNumber:()=>String(++serial),getLiveActor:account=>presence.get(account),getPresence:account=>presence.get(account)||{online:false,authenticated:false},onGaragePkCommitted:accounts=>{notifications.push({accounts,counts:inspect(db=>db.prepare('SELECT COUNT(*) AS n FROM garage_pk_completions').get().n)});}});open();
 function inspect(fn){const db=new DatabaseSync(filename);db.exec('PRAGMA foreign_keys=ON');try{return fn(db);}finally{db.close();}}
 const rows=table=>inspect(db=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 const snapshot=()=>JSON.stringify(tables.map(table=>[table,rows(table)]));
 const user=name=>store.createUser({name,passwordHash:'scrypt$isolated-garage-pk-fixture'}).account;
 const a=user('赛车PK甲'),b=user('赛车PK乙'),c=user('赛车PK丙');
 const friends=(first=a,second=b)=>{const request=store.requestFriend(first,second).request;store.respondFriend(second,request.id,'accept');};
 function room(account,owner=b,scene='garage',server=1){store.savePosition(account,{scene,server,visitOwner:owner});presence.set(account,{online:true,authenticated:true,scene,server,owner});}
 function starter(account){return store.garageAction(account,{action:'claimStarter'}).garage.cars[0].instanceId;}
 const own=starter(a),opponent=starter(b);friends();room(a);room(b);
 const body=(account,fields)=>({requestId:'garage-pk-test-'+(++nonce),expectedVersion:store.getGaragePk(account).garagePk.version,...fields});
 const action=(account,fields)=>store.garagePkAction(account,body(account,fields));
 const invite=(fields={})=>action(a,{action:'invite',garageOwner:b,ownCarInstanceId:own,opponentCarInstanceId:opponent,...fields});
 function start(){const invited=invite().pk;return action(b,{action:'accept',pkId:invited.pkId}).pk;}
 function finish(pk){time=pk.readyAt;store.sweepGaragePk();return store.getGaragePk(a).garagePk.history.find(p=>p.pkId===pk.pkId);}
 // Only prerequisite history/level is seeded; normal accept and both original
 // step-1 dialogues must advance to PK. No injected carPK point or ready step.
 function prepareMission(account){
  inspect(db=>{const profile=JSON.parse(db.prepare('SELECT profile FROM users WHERE account=?').get(account).profile);profile.citizen={xp:CITIZEN_LEVEL_XP[6],honor:0};db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),account);const previous=MISSIONS.slice(0,MISSIONS.findIndex(m=>m.id==='1010')).map(m=>m.id);db.prepare('INSERT INTO mission_progress VALUES(?,?,?) ON CONFLICT(account) DO UPDATE SET data=excluded.data').run(account,JSON.stringify({version:1,activeId:null,step:0,dialogueIndex:0,points:{},claimed:previous,acceptedAt:null,readyAt:null,tutorial:{moved:false,changedScene:false,acknowledged:false}}),time);});
  store.missionAction(account,{action:'accept',missionId:'1010'});
 }
 function talk(account){for(let dialogueIndex=0;dialogueIndex<2;dialogueIndex++)store.missionAction(account,{action:'dialogue',missionId:'1010',step:1,dialogueIndex});assert.equal(store.getMissions(account).missions.active.step,2);}
 t.after(()=>{for(const extra of extraStores)extra.close();store.close();const target=resolve(directory);assert.ok(target.startsWith(root+sep));rmSync(target,{recursive:true,force:true});});
 return {get store(){return store;},filename,a,b,c,own,opponent,presence,notifications,inspect,rows,snapshot,body,action,invite,start,finish,room,starter,prepareMission,talk,now:()=>time,advance:ms=>time+=ms,reopen(){store.close();open();},second(){const extra=createStore({filename,now:()=>time,getPresence:account=>presence.get(account)||{online:false,authenticated:false}});extraStores.push(extra);return extra;}};
}
const rejected=(fn,code)=>assert.throws(fn,error=>error.code===code);

test('two actual owned friend cars accept and auto-complete a draw with private receipts, no fee/reward or solo state mutation',t=>{
 const x=fixture(t);x.prepareMission(x.a);x.talk(x.a);x.prepareMission(x.b);x.talk(x.b);
 const before=x.rows('garage_state'),wallet=[x.store.getProfile(x.a),x.store.getProfile(x.b)];const pk=x.start();
 assert.equal(pk.status,'active');assert.equal(pk.phase,'countdown');assert.equal(pk.garageOwner,x.b);assert.equal(pk.racers.length,2);assert.equal(pk.racers[0].car.instanceId,x.own);assert.equal(pk.racers[1].car.instanceId,x.opponent);assert.equal(x.rows('garage_pk_locks').length,2);assert.equal(x.rows('garage_pk_completions').length,0);assert.equal(x.store.getMissions(x.a).missions.active.step,2);
 x.advance(3000);assert.equal(x.store.getGaragePk(x.b).garagePk.current.phase,'racing');assert.equal(x.store.getGaragePk(x.a).garagePk.current.pkId,pk.pkId);
 const completed=x.finish(pk);assert.equal(completed.status,'completed');assert.equal(completed.result.draw,true);assert.equal(completed.result.winner,null);assert.ok(completed.result.placements.every(p=>p.outcome==='draw'));assert.equal(completed.receipt.account,x.a);assert.equal(completed.receipt.opponent,x.b);
 const peer=x.store.getGaragePk(x.b);assert.equal(peer.garagePk.current,null);assert.equal(peer.garagePk.history[0].receipt.account,x.b);assert.notEqual(peer.garagePk.history[0].receipt.id,completed.receipt.id);assert.equal(peer.profile.account,x.b);
 assert.deepEqual(x.rows('garage_state'),before);assert.equal(x.rows('garage_pk_locks').length,0);assert.equal(x.rows('garage_pk_completions').length,2);
 for(const [i,account]of [x.a,x.b].entries()){const profile=x.store.getProfile(account);for(const key of ['coins','bankCoins','inventory','citizen'])assert.deepEqual(profile[key],wallet[i][key]);assert.equal(x.store.getMissions(account).missions.active.step,3);rejected(()=>x.store.missionAction(account,{action:'claim',missionId:'1010'}),'MISSION_INCOMPLETE');}
 assert.equal(x.rows('mission_receipts').filter(r=>r.kind==='carPk').length,2);assert.equal(x.notifications.at(-1).counts,2);const saved=x.snapshot();for(let i=0;i<3;i++){x.store.sweepGaragePk();x.store.getGaragePk(x.a);}assert.equal(x.snapshot(),saved);
});

test('赛车达人 · 好友平局同列第一，两份防风镜各自入账，重开与两端重读不再抽取',t=>{
 const x=fixture(t),pk=x.start();
 assert.equal(x.rows('summer_marks').length,0);
 x.inspect(db=>db.exec("CREATE TRIGGER no_tally BEFORE INSERT ON summer_marks WHEN (SELECT count(*) FROM summer_marks)>0 BEGIN SELECT RAISE(ABORT,'second driver'); END"));
 assert.throws(()=>x.finish(pk),/second driver/);
 assert.equal(x.rows('summer_marks').length,0);
 assert.equal(x.rows('garage_pk_completions').length,0);
 x.inspect(db=>db.exec('DROP TRIGGER no_tally'));
 const done=x.finish(pk);assert.equal(done.result.draw,true);
 const rows=x.rows('summer_marks');assert.equal(rows.length,2);
 for(const account of [x.a,x.b]){
   const {receipt}=x.store.getGaragePk(account).garagePk.history[0];
   const row=rows.find(m=>m.account===account);
   assert.equal(row.source,'friend:'+pk.pkId);
   assert.ok(row.amount>=5&&row.amount<=10);
   assert.equal(receipt.account,account);
   assert.deepEqual(receipt.summer,{kind:'goggles',day:row.day,lit:true,amount:row.amount,stars:1});
 }
 const retry=x.start();const second=x.finish(retry);
 assert.equal(second.receipt.summer.lit,false);assert.equal(second.receipt.summer.stars,1);
 const before=x.rows('summer_marks');assert.equal(before.length,4);
 x.reopen();x.store.sweepGaragePk();
 for(const person of [x.a,x.b])assert.equal(x.store.getGaragePk(person).garagePk.history.length,2);
 assert.deepEqual(x.rows('summer_marks'),before);
});

test('real completed training yields frozen faster winner and slower loser, both advance participation',t=>{
 const x=fixture(t);for(let n=0;n<5;n++){x.store.garageAction(x.a,{action:'buySupply',kind:'wrenches',quantity:15});const training=x.store.garageAction(x.a,{action:'train',instanceId:x.own,mode:'basic'}).training;x.advance(60000);x.store.garageAction(x.a,{action:'finishTraining',trainingId:training.trainingId});}
 for(const account of [x.a,x.b]){x.prepareMission(account);x.talk(account);}const before=x.rows('garage_state'),pk=x.start();assert.ok(pk.racers[0].car.level>pk.racers[1].car.level);assert.ok(pk.racers[0].durationMs<pk.racers[1].durationMs);
 const result=x.finish(pk);assert.equal(result.result.winner,x.a);assert.equal(result.receipt.outcome,'won');
 assert.ok(result.receipt.summer.amount>=5&&result.receipt.summer.amount<=10);
 assert.equal(x.store.getGaragePk(x.b).garagePk.history[0].receipt.summer.amount,3);
 assert.equal(x.store.getGaragePk(x.b).garagePk.history[0].receipt.outcome,'lost');assert.deepEqual(x.rows('garage_state'),before);for(const account of [x.a,x.b])assert.equal(x.store.getMissions(account).missions.active.step,3);
});

test('completed race before current dialogue/mission keeps a receipt but never skips or retroactively consumes task steps',t=>{
 const x=fixture(t);x.prepareMission(x.a);const pk=x.start();x.finish(pk);assert.equal(x.store.getMissions(x.a).missions.active.step,1);assert.equal(x.store.getMissions(x.b).missions.active,null);x.talk(x.a);x.store.sweepGaragePk();assert.equal(x.store.getMissions(x.a).missions.active.step,2);assert.equal(x.rows('mission_receipts').filter(r=>r.kind==='carPk').length,0);assert.equal(x.rows('garage_pk_completions').length,2);
});

test('both pending and active PK lock selection, training and solo; training/solo prevent reverse PK start',t=>{
 const x=fixture(t),pending=x.invite().pk;
 for(const account of [x.a,x.b])for(const action of ['selectCar','train','startRace'])rejected(()=>x.store.garageAction(account,{action,instanceId:account===x.a?x.own:x.opponent,...(action==='train'?{mode:'basic'}:action==='startRace'?{mode:'solo'}:{})}),'GARAGE_PK_BUSY');
 x.action(x.b,{action:'accept',pkId:pending.pkId});rejected(()=>x.store.garageAction(x.b,{action:'selectCar',instanceId:x.opponent}),'GARAGE_PK_BUSY');x.action(x.a,{action:'cancel',pkId:pending.pkId});
 const training=x.store.garageAction(x.b,{action:'train',instanceId:x.opponent,mode:'basic'}).training;rejected(()=>x.invite(),'GARAGE_TRAINING_ACTIVE');x.advance(60000);x.store.garageAction(x.b,{action:'finishTraining',trainingId:training.trainingId});
 const solo=x.store.garageAction(x.a,{action:'startRace',instanceId:x.own,mode:'solo'}).race;rejected(()=>x.invite(),'GARAGE_RACE_ACTIVE');x.store.garageAction(x.a,{action:'abandonRace',raceId:solo.raceId});assert.equal(x.invite().pk.status,'pending');
});

test('request fingerprints replay one invite/accept across stale versions and reject changed bodies; third actor cannot control/read foreign PK',t=>{
 const x=fixture(t),invite=x.body(x.a,{action:'invite',garageOwner:x.b,ownCarInstanceId:x.own,opponentCarInstanceId:x.opponent});const first=x.store.garagePkAction(x.a,invite);
 assert.equal(x.store.garagePkAction(x.a,invite).replayed,true);assert.equal(x.rows('garage_pk_sessions').length,1);rejected(()=>x.store.garagePkAction(x.a,{...invite,expectedVersion:invite.expectedVersion+1}),'GARAGE_PK_REQUEST_CONFLICT');
 rejected(()=>x.action(x.a,{action:'accept',pkId:first.pk.pkId}),'GARAGE_PK_RECIPIENT');rejected(()=>x.action(x.c,{action:'accept',pkId:first.pk.pkId}),'GARAGE_PK_NOT_FOUND');assert.deepEqual(x.store.getGaragePk(x.c).garagePk.history,[]);
 const accept=x.body(x.b,{action:'accept',pkId:first.pk.pkId});x.store.garagePkAction(x.b,accept);assert.equal(x.store.garagePkAction(x.b,accept).replayed,true);rejected(()=>x.store.garagePkAction(x.a,{action:'cancel',pkId:first.pk.pkId,requestId:'stale-version-123',expectedVersion:0}),'GARAGE_PK_STALE');const completed=x.finish(x.store.getGaragePk(x.a).garagePk.current);assert.equal(x.store.garagePkAction(x.b,accept).pk.receipt.outcome,'draw');assert.equal(x.rows('garage_pk_completions').length,2);assert.equal(completed.result.draw,true);
});

test('friend/online/room/ownership prerequisites are authoritative and reject actor/result/price fields',t=>{
 const x=fixture(t);rejected(()=>x.invite({ownCarInstanceId:x.opponent}),'GARAGE_CAR_NOT_OWNED');rejected(()=>x.invite({garageOwner:x.a}),'GARAGE_PK_SELF');rejected(()=>x.invite({garageOwner:x.c}),'GARAGE_PK_FRIEND_REQUIRED');
 for(const extra of [{actor:x.b},{result:{winner:x.a}},{price:0},{success:true},{server:1},{scene:'garage'},{owner:x.b}])rejected(()=>x.invite(extra),'GARAGE_PK_FIELDS');
 x.presence.set(x.b,{...x.presence.get(x.b),authenticated:false});rejected(()=>x.invite(),'GARAGE_PK_OFFLINE');x.room(x.b,x.b,'garage',2);rejected(()=>x.invite(),'GARAGE_PK_SCOPE');x.room(x.b,x.b);x.room(x.a,x.a);rejected(()=>x.invite(),'GARAGE_PK_SCOPE');x.room(x.a);assert.equal(x.rows('garage_pk_sessions').length,0);
});

test('rejected/cancelled/expired/disconnected/revoked/left races release both locks and never advance tasks',t=>{
 const x=fixture(t);for(const account of [x.a,x.b]){x.prepareMission(account);x.talk(account);}
 let pk=x.invite().pk;assert.equal(x.action(x.b,{action:'reject',pkId:pk.pkId}).pk.status,'rejected');pk=x.invite().pk;assert.equal(x.action(x.a,{action:'cancel',pkId:pk.pkId}).pk.status,'cancelled');pk=x.invite().pk;x.advance(60000);assert.equal(x.store.getGaragePk(x.a).garagePk.history[0].status,'expired');
 pk=x.start();x.presence.delete(x.b);x.store.garagePkPresenceChanged(x.b);assert.equal(x.store.getGaragePk(x.a).garagePk.history[0].status,'disconnected');x.room(x.b);
 pk=x.start();x.store.blockFriend(x.b,x.a);x.store.garagePkPresenceChanged(x.a);assert.equal(x.store.getGaragePk(x.a).garagePk.history[0].endReason,'friend-permission-revoked');x.store.unblockFriend(x.b,x.a);const request=x.store.requestFriend(x.a,x.b).request;x.store.respondFriend(x.b,request.id,'accept');
 pk=x.start();x.room(x.a,x.a,'home');x.store.garagePkPresenceChanged(x.a);assert.equal(x.store.getGaragePk(x.b).garagePk.history[0].endReason,'scope-left');assert.equal(x.rows('garage_pk_locks').length,0);assert.equal(x.rows('garage_pk_completions').length,0);for(const account of [x.a,x.b])assert.equal(x.store.getMissions(account).missions.active.step,2);
});

test('restart preserves frozen timing; GET or a second SQLite connection completes only once',t=>{
 const x=fixture(t),pk=x.start(),snapshot=pk.racers;x.reopen();assert.deepEqual(x.store.getGaragePk(x.a).garagePk.current.racers,snapshot);x.advance(pk.readyAt-x.now());const second=x.second();const result=second.getGaragePk(x.b).garagePk.history[0];assert.equal(result.status,'completed');x.store.sweepGaragePk();assert.equal(x.rows('garage_pk_completions').length,2);assert.deepEqual(result.racers.map(r=>r.durationMs),pk.racers.map(r=>r.durationMs));
});

test('a restart with no authenticated live presence aborts even when persisted time has elapsed',t=>{
 const x=fixture(t),pk=x.start();x.presence.clear();x.advance(pk.readyAt-x.now());x.reopen();assert.equal(x.store.getGaragePk(x.a).garagePk.history[0].status,'disconnected');assert.equal(x.rows('garage_pk_completions').length,0);assert.equal(x.rows('summer_marks').length,0);
});

test('second profile failure rolls back both receipts, first profile, missions, final result and locks; retry completes once',t=>{
 const x=fixture(t);for(const account of [x.a,x.b]){x.prepareMission(account);x.talk(account);}const pk=x.start();x.advance(pk.readyAt-x.now());
 x.inspect(db=>db.exec(`CREATE TRIGGER isolated_second_profile_failure BEFORE UPDATE ON users WHEN OLD.account='${x.b}' BEGIN SELECT RAISE(ABORT,'isolated-second-profile-failure'); END;`));const before=x.snapshot(),notices=x.notifications.length;assert.throws(()=>x.store.sweepGaragePk(),/isolated-second-profile-failure/);assert.equal(x.snapshot(),before);assert.equal(x.notifications.length,notices);
 x.inspect(db=>db.exec('DROP TRIGGER isolated_second_profile_failure'));x.store.sweepGaragePk();assert.equal(x.rows('garage_pk_completions').length,2);assert.equal(x.rows('garage_pk_locks').length,0);for(const account of [x.a,x.b])assert.equal(x.store.getMissions(account).missions.active.step,3);
});

test('second mission hook failure rolls back all finalization and emits no uncommitted notification',t=>{
 const x=fixture(t);for(const account of [x.a,x.b]){x.prepareMission(account);x.talk(account);}const pk=x.start();x.advance(pk.readyAt-x.now());
 x.inspect(db=>db.exec(`CREATE TRIGGER isolated_second_hook_failure BEFORE INSERT ON mission_receipts WHEN NEW.account='${x.b}' AND NEW.kind='carPk' BEGIN SELECT RAISE(ABORT,'isolated-second-hook-failure'); END;`));const before=x.snapshot(),notices=x.notifications.length;assert.throws(()=>x.store.getGaragePk(x.a),/isolated-second-hook-failure/);assert.equal(x.snapshot(),before);assert.equal(x.notifications.length,notices);x.inspect(db=>db.exec('DROP TRIGGER isolated_second_hook_failure'));x.store.sweepGaragePk();assert.equal(x.rows('garage_pk_completions').length,2);assert.equal(x.rows('mission_receipts').filter(r=>r.kind==='carPk').length,2);
});

test('carPK cannot be fabricated through generic hooks or arbitrary completion identifiers; solo is neither PK nor rally',t=>{
 const x=fixture(t);x.prepareMission(x.a);x.talk(x.a);rejected(()=>x.store.recordTrustedAction(x.a,'specialAction',{action:'carPk',receiptId:'fake-pk-receipt',success:true,targetAccount:x.b}),'MISSION_EVIDENCE');rejected(()=>x.store.recordTrustedAction(x.a,'carPk',{pkId:'fake-pk-123',receiptId:'fake-receipt-123',opponentAccount:x.b}),'MISSION_EVIDENCE');
 const solo=x.store.garageAction(x.a,{action:'startRace',instanceId:x.own,mode:'solo'}).race;x.advance(solo.readyAt-x.now());x.store.garageAction(x.a,{action:'finishRace',raceId:solo.raceId});assert.equal(x.store.getMissions(x.a).missions.active.step,2);assert.equal(x.rows('garage_pk_completions').length,0);assert.equal(x.rows('mission_receipts').filter(r=>r.kind==='carPk').length,0);
});

test('dedicated hook checks both same-database participant receipts, frozen result and real car ownership',t=>{
 const x=fixture(t),pk=x.start(),completed=x.finish(pk);x.prepareMission(x.a);x.talk(x.a);
 const completion=x.rows('garage_pk_completions').find(r=>r.account===x.b),session=x.rows('garage_pk_sessions')[0],garage=x.rows('garage_state').find(r=>r.account===x.b),payload={pkId:pk.pkId,receiptId:completed.receipt.id,opponentAccount:x.b};
 const check=()=>{const before=x.snapshot();rejected(()=>x.store.recordTrustedAction(x.a,'carPk',payload),'MISSION_EVIDENCE');assert.equal(x.snapshot(),before);assert.equal(x.store.getMissions(x.a).missions.active.step,2);};
 x.inspect(db=>db.prepare('DELETE FROM garage_pk_completions WHERE pk_id=? AND account=?').run(pk.pkId,x.b));check();x.inspect(db=>db.prepare('INSERT INTO garage_pk_completions VALUES(?,?,?,?,?,?)').run(completion.pk_id,completion.account,completion.opponent,completion.receipt_id,completion.detail,completion.completed_at));
 const detail={...JSON.parse(completion.detail),opponentCarInstanceId:'fake-car-instance'};x.inspect(db=>db.prepare('UPDATE garage_pk_completions SET detail=? WHERE pk_id=? AND account=?').run(JSON.stringify(detail),pk.pkId,x.b));check();x.inspect(db=>db.prepare('UPDATE garage_pk_completions SET detail=? WHERE pk_id=? AND account=?').run(completion.detail,pk.pkId,x.b));
 const race=JSON.parse(session.data);race.result.winner=x.a;race.result.draw=false;x.inspect(db=>db.prepare('UPDATE garage_pk_sessions SET data=? WHERE pk_id=?').run(JSON.stringify(race),pk.pkId));check();x.inspect(db=>db.prepare('UPDATE garage_pk_sessions SET data=? WHERE pk_id=?').run(session.data,pk.pkId));
 const host=JSON.parse(garage.data);host.cars=[];x.inspect(db=>db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(host),x.b));check();
});

test('E1 decoration uses completed friend PK, not invitation, acceptance, tutorial or shared room visits',t=>{
 const x=fixture(t),{a,b,c,own,opponent}=x;
 const paint=(account,instanceId,paintId,previousPaintId='',extra={})=>x.store.garageAction(account,{action:'paintCar',instanceId,paintId,previousPaintId,...extra}).garage;
 const garage=who=>x.store.getGarage(who).garage;
 const mine=x.starter(c);x.room(c,c);
 const before=x.snapshot();
 rejected(()=>paint(a,own,'ocean'),'GARAGE_PAINT_SCENE');
 rejected(()=>paint(b,own,'ocean'),'GARAGE_CAR_NOT_OWNED');
 for(const bad of [undefined,null,'__proto__','zzz',true,42,{}])rejected(()=>paint(b,opponent,bad),'GARAGE_PAINT_UNKNOWN');
 rejected(()=>paint(b,opponent,'ocean','',{completedFriendRaces:33}),'GARAGE_FIELDS');
 rejected(()=>paint(b,opponent,'ocean'),'GARAGE_PAINT_LOCKED');
 assert.equal(x.snapshot(),before);
 const empty=x.invite().pk;x.action(b,{action:'reject',pkId:empty.pkId});
 const cancelled=x.start();x.action(a,{action:'cancel',pkId:cancelled.pkId});
 const pk=x.start();
 assert.equal(garage(b).completedFriendRaces,0);rejected(()=>paint(b,opponent,'ocean'),'GARAGE_PK_BUSY');
 x.finish(pk);x.store.sweepGaragePk();assert.equal(garage(a).completedFriendRaces,1);assert.equal(garage(b).completedFriendRaces,1);
 rejected(()=>paint(c,mine,'ocean'),'GARAGE_PAINT_LOCKED');rejected(()=>paint(b,opponent,'berry'),'GARAGE_PAINT_LOCKED');
 const saved=garage(b),profile=x.store.getProfile(b),colored=paint(b,opponent,'ocean');
 assert.equal(colored.cars[0].paintId,'ocean');assert.deepEqual(colored.cars[0].stats,saved.cars[0].stats);
 for(const field of ['energy','wrenches','eggCrystals','tasks','xp','selectedCarId'])assert.deepEqual(colored[field],saved[field]);
 assert.equal(x.store.getProfile(b).coins,profile.coins);
 rejected(()=>paint(b,opponent,'ocean'),'GARAGE_PAINT_CHANGED');
 rejected(()=>paint(b,opponent,'ocean','ocean'),'GARAGE_PAINT_SAME');
 x.reopen();
 const guest=x.store.getGarage(a,b).garage;
 assert.equal(guest.cars[0].paintId,'ocean');assert.ok(!('completedFriendRaces' in guest));
 assert.equal(garage(a).cars[0].paintId,undefined);assert.equal(garage(c).completedFriendRaces,0);
 const next=x.start(),car=next.racers.find(r=>r.account===b).car;
 assert.equal(car.paintId,'ocean');assert.ok(!('completedFriendRaces' in car));
 assert.equal(next.racers[0].durationMs,next.racers[1].durationMs);
 rejected(()=>paint(b,opponent,'','ocean'),'GARAGE_PK_BUSY');
 x.finish(next);assert.equal(paint(b,opponent,'berry','ocean').cars[0].paintId,'berry');
 const last=x.start();x.finish(last);
 assert.equal(paint(b,opponent,'grape','berry').cars[0].paintId,'grape');
 assert.equal(paint(b,opponent,'','grape').cars[0].paintId,undefined);
 assert.equal(x.store.getGaragePk(b).garagePk.history.find(p=>p.pkId===next.pkId).racers[1].car.paintId,'ocean');
 x.room(a,a);assert.equal(paint(a,own,'berry').cars[0].paintId,'berry');
 x.store.garageAction(a,{action:'train',mode:'basic',instanceId:own});
 rejected(()=>paint(a,own,'','berry'),'GARAGE_TRAINING_ACTIVE');
});

test('an ice cream racer keeps its model, stats and earned livery in both PK views without disclosing farm stock',t=>{
 const x=fixture(t),exchange=()=>x.store.garageAction(x.b,{action:'exchangeCar',carId:'41000099',energy:1000,scoops:0});
 const busy=x.invite().pk;rejected(exchange,'GARAGE_PK_BUSY');
 x.action(x.b,{action:'reject',pkId:busy.pkId});
 const ice=exchange().exchange.car,pk=()=>{
  const invitation=x.invite({opponentCarInstanceId:ice.instanceId}).pk;
  return x.action(x.b,{action:'accept',pkId:invitation.pkId}).pk;
 };
 assert.match(ice.image,/41000099-v1\.svg$/);
 const paint=()=>x.store.garageAction(x.b,{action:'paintCar',instanceId:ice.instanceId,previousPaintId:'',paintId:'ocean'});
 rejected(paint,'GARAGE_PAINT_LOCKED');
 const first=pk();
 assert.equal(first.racers[1].car.id,ice.id);assert.equal(first.racers[1].car.image,ice.image);
 assert.deepEqual(first.racers[1].car.stats,first.racers[0].car.stats);
 assert.equal(x.finish(first).result.draw,true);paint();
 const next=pk();
 for(const account of [x.a,x.b]){
  const view=x.store.getGaragePk(account).garagePk.current;
  assert.equal(view.racers[1].car.paintId,'ocean');assert.equal(view.racers[1].car.name,'冰淇淋');
  assert.equal(view.racers[1].car.image,ice.image);
  assert.doesNotMatch(JSON.stringify(view),/"scoops"|"iceCream"|"farmLevel"/);
 }
 assert.equal(x.finish(next).status,'completed');
});

test('改装按同一辆车及品质核算好友完赛，拒绝借车、伪造和重放，豪华封顶',t=>{
 const x=fixture(t),ctx={sessionId:'fixture'},payload={action:'tuneCar',instanceId:x.opponent,previousTier:0};
 const tune=(tier=0)=>x.store.garageAction(x.b,{...payload,previousTier:tier},ctx);
 const plans=()=>x.store.getGarage(x.b).garage.tuning;
 const coins=x.store.getProfile(x.b).coins;
 assert.equal(x.store.getGarage(x.a,x.b).garage.tuning,undefined);
 rejected(()=>x.store.garageAction(x.a,{...payload,instanceId:x.own},ctx),'GARAGE_TUNE_ROOM');
 rejected(()=>x.store.garageAction(x.b,payload),'GARAGE_TUNE_ROOM');
 rejected(()=>x.store.garageAction(x.b,{...payload,instanceId:x.own},ctx),'GARAGE_CAR_NOT_OWNED');
 rejected(()=>x.store.garageAction(x.b,{...payload,parts:['43000051']},ctx),'GARAGE_FIELDS');
 const ids=[];
 for(let tier=0;tier<4;tier++){
  assert.equal(plans()[0].finishes,0);
  rejected(()=>tune(tier),'GARAGE_TUNE_PARTS');
  for(let i=1;i<=5;i++){
   const pk=x.start();
   if(i===1){
    rejected(()=>tune(tier),'GARAGE_PK_BUSY');
    assert.equal(plans()[0].finishes,0);
    if(tier)assert.ok(pk.racers[1].durationMs<pk.racers[0].durationMs);
   }
   x.finish(pk);
   x.store.sweepGaragePk();
   assert.equal(plans()[0].parts.filter(p=>p.source).length,i);
  }
  x.reopen();
  const result=tune(tier),car=result.garage.cars[0];
  assert.equal(car.quality,['初级','中级','高级','豪华'][tier]);
  assert.equal(car.level,1);assert.equal(car.stats.speed,44+2*tier);
  ids.push(...result.tuned.parts);
  rejected(()=>tune(tier),'GARAGE_TUNE_CHANGED');
  assert.equal(result.profile.coins,coins);
 }
 assert.deepEqual(ids,Array.from({length:20},(_,i)=>String(43000051+i)));
 rejected(()=>tune(4),'GARAGE_TUNE_MAX');
 assert.equal(plans()[0].next,null);
 assert.equal(x.store.getGarage(x.a).garage.tuning[0].finishes,20);
 assert.equal(x.store.getGarage(x.a).garage.cars[0].stats.speed,42);
});

test('同档训练完成获得图纸，普通训练不发剩余四件，收集不能跳档',t=>{
 const x=fixture(t),act=body=>x.store.garageAction(x.b,body,{sessionId:'fixture'}),instanceId=x.opponent;
 const tune=()=>act({action:'tuneCar',instanceId,previousTier:0});
 const {training}=act({action:'train',instanceId,mode:'basic'});
 rejected(tune,'GARAGE_TRAINING_ACTIVE');
 x.advance(60000);
 const trained=act({action:'finishTraining',trainingId:training.trainingId});
 assert.deepEqual(trained.garage.tuning[0].parts.map(p=>p.source),[null,null,null,null,'训练']);
 assert.equal(trained.garage.cars[0].diagramTier,undefined);
 for(let i=0;i<3;i++)x.finish(x.start());
 rejected(tune,'GARAGE_TUNE_PARTS');
 x.finish(x.start());
 assert.equal(tune().garage.tuning[0].parts.some(p=>p.source),false);
});

test('好友赛完赛才抽车饰，重读、重开、撤销和单人赛都不能另抽，访客只看得到装上的一件',t=>{
 const x=fixture(t),{a,b,opponent:instanceId}=x,context={sessionId:'active'};
 const read=()=>x.store.getGarage(b).garage;
 const fit=(charmId,version=0,options=context,extra={})=>x.store.garageAction(b,{action:'fitCharm',instanceId,charmId,version,...extra},options);
 const challenge=x.invite().pk;
 x.action(a,{action:'cancel',pkId:challenge.pkId});
 assert.deepEqual(read().charmCase,{owned:[],guaranteed:true});
 rejected(()=>fit('42000024'),'GARAGE_CHARM_LOCKED');
 const pk=x.start();
 rejected(()=>fit('42000024'),'GARAGE_PK_BUSY');
 x.finish(pk);
 const receipt=x.store.getGaragePk(b).garagePk.history[0].receipt;
 const id=receipt.charm.id;
 assert.ok(x.store.getGarage(b).catalog.charms.some(c=>c.id===id&&c.name===receipt.charm.name));
 const before=read();
 assert.deepEqual(before.charmCase,{owned:[id],guaranteed:false});
 const snapshot=x.snapshot();
 x.reopen();x.store.sweepGaragePk();
 assert.deepEqual(x.store.getGaragePk(b).garagePk.history[0].receipt,receipt);
 assert.deepEqual(read().charmCase,before.charmCase);
 assert.equal(x.snapshot(),snapshot);
 rejected(()=>fit('60015'),'GARAGE_CHARM_UNKNOWN');
 rejected(()=>fit('42000032'),'GARAGE_CHARM_LOCKED');
 rejected(()=>fit(id,0,{}),'GARAGE_CHARM_ROOM');
 rejected(()=>fit(id,0,context,{instanceId:x.own}),'GARAGE_CAR_NOT_OWNED');
 rejected(()=>fit(id,0,context,{owned:[id]}),'GARAGE_FIELDS');
 rejected(()=>x.store.garageAction(a,{action:'fitCharm',instanceId:x.own,charmId:id,version:0},context),'GARAGE_CHARM_ROOM');
 assert.equal(x.snapshot(),snapshot);
 x.store.garageAction(b,{action:'paintCar',instanceId,paintId:'ocean',previousPaintId:''});
 const result=fit(id);
 assert.deepEqual(result.fitted,{instanceId,charmId:id,version:1,name:receipt.charm.name});
 const visitor=x.store.getGarage(a,b).garage;
 assert.equal(visitor.cars[0].charmId,id);assert.equal(visitor.charmCase,undefined);
 assert.equal(visitor.cars[0].charmVersion,undefined);
 const {vehicle,stock}=x.store.getBackpack(b).book;
 assert.equal(vehicle.charmId,id);assert.equal(vehicle.paintId,'ocean');
 assert.deepEqual(stock.paint.map(c=>c.id),['ocean',id]);
 const second=x.start();
 assert.equal(second.racers.find(r=>r.account===b).car.charmId,id);
 x.action(a,{action:'cancel',pkId:second.pkId});
 assert.deepEqual(read().charmCase,before.charmCase);
 x.reopen();
 assert.equal(read().cars[0].charmId,id);
 const clear=fit('',1).garage;
 assert.equal(clear.cars[0].charmId,undefined);assert.equal(clear.cars[0].paintId,'ocean');
 for(const key of ['wrenches','energy','xp','selectedCarId'])assert.equal(clear[key],before[key]);
 assert.deepEqual(clear.cars[0].stats,before.cars[0].stats);
 rejected(()=>fit(id,0),'GARAGE_CHARM_CHANGED');
 rejected(()=>fit('',2),'GARAGE_CHARM_SAME');
 const solo=x.store.garageAction(b,{action:'startRace',instanceId,mode:'solo'}).race;
 rejected(()=>fit(id,2),'GARAGE_RACE_ACTIVE');
 x.advance(solo.readyAt-x.now());x.store.garageAction(b,{action:'finishRace',raceId:solo.raceId});
 assert.deepEqual(read().charmCase,before.charmCase);
});

test('两位车手逐场核对私人回执，最迟十五场集齐且不重复，旧完赛回执只读兼容',t=>{
 const x=fixture(t),accounts=[x.a,x.b];
 const obtained=[[],[]],guaranteed=[true,true];
 for(let n=1;n<=16;n++){
  x.finish(x.start());
  for(const [i,account] of accounts.entries()){
   const prize=x.store.getGaragePk(account).garagePk.history[0].receipt.charm;
   if(guaranteed[i]&&obtained[i].length<8)assert.ok(prize);
   if(prize){assert.ok(!obtained[i].includes(prize.id));obtained[i].push(prize.id);}
   guaranteed[i]=!prize&&obtained[i].length<8;
   assert.deepEqual(x.store.getGarage(account).garage.charmCase,{owned:obtained[i],guaranteed:guaranteed[i]});
   if(n>=15)assert.equal(obtained[i].length,8);
  }
 }
 x.inspect(db=>db.prepare("UPDATE garage_pk_completions SET detail=json_remove(detail,'$.charm') WHERE account=?").run(x.a));
 const before=x.snapshot();
 const current=x.store.getGarage(x.a);
 assert.deepEqual(current.garage.charmCase.owned,current.catalog.charms.map(c=>c.id));
 assert.equal(x.snapshot(),before);
});

function startContest(x){
 const {pk}=x.invite({contest:true});
 return x.action(x.b,{action:'accept',pkId:pk.pkId,contest:true}).pk;
}
const balances=(x,account)=>{
 const {garage:g}=x.store.getGarage(account);
 return [g.wrenches,g.energy,g.racingReputation];
};
test('声望赛 · 平局双方领奖，发起者只扣两把，原任务同时前进，重读和重启不会重发',t=>{
 const x=fixture(t);
 for(const user of [x.a,x.b]){x.prepareMission(user);x.talk(user);}
 const old=x.rows('garage_state'),pk=startContest(x);
 assert.equal(pk.contest,true);assert.deepEqual(x.rows('garage_state'),old);
 assert.equal(pk.reward,null);
 const done=x.finish(pk);
 assert.equal(done.receipt.outcome,'draw');assert.equal(done.rulesVersion,'local-friend-contest-v1');
 assert.deepEqual(done.fee,{coins:0,energy:0,wrenches:2});
 assert.deepEqual(done.reward,{energy:15,reputation:2,reputationId:'60023',wrenchesLeft:28,energyTotal:5015,reputationTotal:2});
 const peer=x.store.getGaragePk(x.b).garagePk.history[0];
 assert.equal(peer.fee.wrenches,0);assert.equal(peer.reward.wrenchesLeft,30);
 assert.equal(peer.receipt.account,x.b);assert.equal(peer.reward.reputationTotal,2);
 assert.equal(x.store.getGarage(x.a,x.b).garage.racingReputation,undefined);
 assert.equal(x.rows('mission_receipts').filter(r=>r.kind==='carPk').length,2);
 const after=x.snapshot();
 for(const user of [x.a,x.b]){
  assert.equal(x.store.getMissions(user).missions.active.step,3);
  assert.equal(x.store.getGaragePk(user).garagePk.history[0].reward.energy,15);
 }
 assert.deepEqual(x.snapshot(),after);
 const other=createStore({filename:x.filename,now:x.now,getPresence:id=>x.presence.get(id)});
 try{
  assert.deepEqual(other.getGaragePk(x.a).garagePk.history[0].receipt,done.receipt);
  assert.equal(other.getGarage(x.a).garage.racingReputation,2);assert.deepEqual(x.snapshot(),after);
 }finally{other.close();}
});

test('声望赛 · 训练变快后胜负双方获得各自数额，随后免费比赛不扣费、不重复加声望',t=>{
 for(const lead of ['a','b']){
  const x=fixture(t),who=x[lead];
  for(let n=0;n<5;n++){
   x.store.garageAction(who,{action:'buySupply',kind:'wrenches',quantity:15});
   const {training}=x.store.garageAction(who,{action:'train',instanceId:who===x.a?x.own:x.opponent,mode:'basic'});x.advance(60000);
   x.store.garageAction(who,{action:'finishTraining',trainingId:training.trainingId});
  }
  const done=x.finish(startContest(x));
  assert.equal(done.result.winner,who);
  assert.deepEqual(balances(x,x.a),who===x.a?[28,5020,3]:[28,5010,1]);
  assert.deepEqual(balances(x,x.b),who===x.b?[30,5020,3]:[30,5010,1]);
  const old=x.rows('garage_state');assert.equal(x.finish(x.start()).reward,null);
  assert.deepEqual(x.rows('garage_state'),old);
 }
});

test('声望赛 · 拒绝、撤回、掉线、换服和扳手不足不扣费，旧版接受键不能同意新赛制',t=>{
 for(const kind of ['reject','cancel','offline','server','expired']){
  const x=fixture(t),old=x.rows('garage_state'),{pk}=x.invite({contest:true});
  const answer={pkId:pk.pkId,action:'accept'};
  rejected(()=>x.action(x.b,answer),'GARAGE_PK_TERMS');
  if(kind==='reject')x.action(x.b,{...answer,action:'reject'});
  else if(kind==='expired')x.advance(61000);
  else{
   x.action(x.b,{...answer,contest:true});
   if(kind==='cancel')x.action(x.a,{...answer,action:'cancel'});
   if(kind==='offline')x.presence.delete(x.b);
   if(kind==='server')x.room(x.a,x.b,'garage',2);
  }
  x.store.sweepGaragePk();
  assert.deepEqual(x.rows('garage_state'),old);assert.equal(x.rows('garage_pk_completions').length,0);
  assert.equal(x.rows('garage_pk_locks').length,0);
 }
 const x=fixture(t);
 x.inspect(db=>db.prepare("UPDATE garage_state SET data=json_set(data,'$.wrenches',1) WHERE account=?").run(x.a));
 rejected(()=>x.invite({contest:true}),'GARAGE_PK_WRENCHES');
 const {pk}=x.invite();
 rejected(()=>x.action(x.b,{action:'accept',pkId:pk.pkId,contest:true}),'GARAGE_PK_TERMS');
 assert.equal(x.store.getGaragePk(x.a).garagePk.current.status,'pending');
});

test('声望赛 · 第二个车库写入失败撤销整场，资源上限只加余额空间',t=>{
 const x=fixture(t);
 for(const user of [x.a,x.b]){x.prepareMission(user);x.talk(user);}
 x.inspect(db=>db.prepare("UPDATE garage_state SET data=json_set(data,'$.energy',999999,'$.racingReputation',1000000) WHERE account=?").run(x.b));
 const pk=startContest(x);x.advance(pk.readyAt-x.now());
 x.inspect(db=>db.exec(`CREATE TRIGGER fail_peer BEFORE UPDATE ON garage_state WHEN OLD.account='${x.b}' BEGIN SELECT RAISE(ABORT,'fail race'); END`));
 const old=x.snapshot();assert.throws(()=>x.store.sweepGaragePk(),/fail race/);assert.equal(x.snapshot(),old);
 x.inspect(db=>db.exec('DROP TRIGGER fail_peer'));x.store.sweepGaragePk();
 const peer=x.store.getGaragePk(x.b).garagePk.history[0].reward;
 assert.equal(peer.energy,1);assert.equal(peer.reputation,0);assert.equal(peer.energyTotal,1000000);
 assert.deepEqual(balances(x,x.a),[28,5015,2]);
 assert.equal(x.rows('mission_receipts').filter(r=>r.kind==='carPk').length,2);
});
