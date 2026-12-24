import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {randomUUID,randomBytes} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {createStore} from '../server/store.mjs';
import {createSpiritState} from '../server/spirit-state.mjs';
import {SPIRIT_RULES as R} from '../server/spirit-catalog.mjs';

const duration=1200000,day=86400000;
const order=(s,fields)=>({requestId:randomBytes(16).toString('hex'),revision:s.revision,...fields});
function setup(t,options={}){
 const g=sceneActivity(t),{store,player,actors,db,now,tick}=g;
 const a=player('湿地队长','1'),b=player('湿地向导','1');
 const board=(p=a)=>store.getSports(p.account,p.context).sports;
 const join=p=>store.sportsAction(p.account,{action:'join',ticket:board(p).ticket,answers:[1,2,1],requestId:randomUUID()},p.context);
 function enter(p=a,server=1){
   p.visit('spiritRoom',server);actors.get(p.account).owner=p.account;
   store.savePosition(p.account,{scene:'spiritRoom',server,visitOwner:p.account});
 }
 if(options.join!==false)join(a);
 const week=board().diamonds.now.week;tick(week+2*day-now());
 for(const p of [a,b]){
   enter(p);store.chooseStarterSpirit(p.account,'numbMonkey');
 }
 const get=(p=a)=>store.getSpiritTreasure(p.account,p.context);
 const act=(cmd,p=a)=>store.spiritTreasureAction(p.account,cmd,p.context);
 const roster=()=>store.getSpirits(a.account).spirits;
 const pet=body=>store.spiritAction(a.account,body,a.context);
 const id=roster().owned[0].instanceId;
 const doPet=(action,instanceId=id)=>pet({action,instanceId});
 const add=(species='seedBaby')=>{
   const {egg}=pet({action:'buyEgg',id:species});
   return pet({action:'instantHatch',eggId:egg.eggId}).hatched.instanceId;
 };
 const win=()=>{
   const {course:c,owned:[row]}=roster();
   if(row.hp<row.stats.maxHp||row.mp<row.stats.maxMp)doPet('rest');
   let f=pet({action:'startFight',mode:'course',instanceId:id,day:c.day,entries:c.entries,stage:c.cleared+1}).fight;
   while(f.status==='active')f=pet({action:'fightTurn',fightId:f.fightId,expectedTurn:f.turn,move:'element'}).spirits.fight;
   assert.equal(f.status,'won');
   if(f.reward.chest)pet({action:'openCourseChest',fightId:f.fightId,choice:'lemon'});
 };
 const depart=(ids=[id])=>order(get(),{action:'depart',instanceIds:ids});
 const collect=()=>order(get(),{action:'collect',tripId:get().wetland.active.id});
 const score=()=>board().diamonds.now.matches.find(m=>m.id==='treasure').me;
 const privateBag=createSpiritState({db,now,one:(sql,...args)=>db.prepare(sql).get(...args),
   run:(sql,...args)=>db.prepare(sql).run(...args)});
 const stock=()=>privateBag.read(a.account);
 const fixture=patch=>privateBag.write(a.account,{...stock(),...patch});
 const saved=()=>['users','spirit_treasure','spirit_state','mission_progress','sports_diamonds','mission_receipts']
   .map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 return {...g,a,b,join,board,week,enter,get,act,roster,pet,id,doPet,add,win,depart,collect,score,stock,fixture,saved};
}

test('干巴巴湿地 · 两胜出发，4 只同去、1 只留家，断线重连、20 分钟、并发收取、仓库取回与任务',async t=>{
 const g=setup(t),{a,id,add,win,doPet,pet,roster,depart,collect,get,tick,score}=g;
 a.mission('1014',2);
 const ids=[id,add('dropBaby'),add('thunderMice'),add('seedBaby')],stay=add('numbMonkey');
 win();win();doPet('follow');
 pet({action:'prefer',instanceId:id,preferred:true,expectedRevision:a.profile().revision});
 const path='spirits/treasure/action',req=await activityApi(t,g),post=cmd=>req(a,path,cmd);
 const order=depart(ids),purse=a.profile().coins;
 assert.equal(get().wetland.compass.count,2);
 const team=await Promise.all([post(order),post(order),post(order)]);
 assert.equal(team.filter(v=>v.status===200&&!v.replayed).length,1);
 assert.ok(team.every(v=>v.status===200&&v.profile.spirit===null&&v.wetland.compass.count===0));
 const {active:trip}=get().wetland;
 assert.deepEqual(trip.members.map(m=>m.instanceId),ids);
 assert.equal(trip.readyAt-trip.startedAt,duration);assert.equal(trip.remainingMs,duration);
 assert.equal(a.profile().spiritInstance,null);assert.equal(roster().preferred,null);
 assert.equal(roster().owned.filter(p=>p.location==='expedition').length,4);
 assert.deepEqual(get().pets.map(p=>p.instanceId),[stay]);assert.equal(score().points,0);
 assert.equal((await post(depart([stay]))).code,'WETLAND_ACTIVE');
 for(const action of ['carry','store','train','rest','release','follow','finishTraining'])
   assert.throws(()=>doPet(action),{code:'SPIRIT_AWAY'});
 assert.throws(()=>pet({action:'startFight',mode:'trial',instanceId:id}),{code:'SPIRIT_AWAY'});
 assert.equal(g.store.spiritAvailable(a.account,id),false);
 const cmd=collect();
 tick(duration-1);assert.equal((await post(cmd)).code,'WETLAND_EARLY');assert.equal(get().wetland.active.remainingMs,1);
 const boot=createStore({filename:g.filename,now:g.now,getLiveActor:k=>g.actors.get(k)});
 try{
   assert.equal(boot.getSpiritTreasure(a.account,a.context).wetland.active.id,trip.id);
   tick(1);
   assert.ok(boot.getSpiritTreasure(a.account,a.context).wetland.active.ready);
   assert.equal(score().points,0);
 }finally{boot.close();}
 const out=await Promise.all([post(cmd),post(cmd),post(cmd)]);
 assert.equal(out.filter(v=>v.status===200&&!v.replayed).length,1);
 const r=get().wetland.receipt;
 assert.ok(out.every(v=>v.status===200&&v.wetland.receipt.id===trip.id));
 assert.equal(r.sports.source,trip.id);assert.equal(r.sports.amount,20);
 assert.equal(r.collectedAt,r.readyAt);assert.ok(r.advanced);assert.equal(a.progress().status,'ready');
 assert.deepEqual(score(),{points:20,plays:1,rank:1});assert.equal(a.profile().coins,purse);
 assert.equal(roster().medicines.find(m=>m.id==='spring').count,1);
 assert.equal(roster().owned.filter(row=>row.location==='storage').length,4);
 assert.equal(g.store.spiritAvailable(a.account,id),true);doPet('carry');
 assert.equal(get().pets.length,2);assert.equal((await post(cmd)).replayed,true);
 assert.equal(roster().owned.find(r=>r.instanceId===id).location,'bag');
});

test('干巴巴湿地 · 连续两天真实闯关，四次派遣实得药水、盒币、能使用的经验果和待孵化蛋',t=>{
 const g=setup(t),{a,id,act,win,roster,get,score,depart,tick,collect,doPet,pet}=g;
 const kinds=['medicine','coins','experience','egg'],points=[20,10,50,200];
 let total=0;
 for(let i=0;i<4;i++){
   if(i===2)tick(roster().course.resetAt-g.now());
   win();win();
   const next=get().wetland.next,purse=a.profile().coins;
   assert.equal(next.kind,kinds[i]);const trip=act(depart()).wetland.active;
   assert.deepEqual(trip.reward,next);tick(duration);
   const r=act(collect()).wetland.receipt;
   total+=points[i];assert.equal(r.sports.amount,points[i]);assert.equal(r.sports.total,total);
   assert.equal(a.profile().coins,purse+(i===1?5:0));
   assert.equal(get().wetland.compass.count,0);doPet('carry');
   if(i===2){
     assert.equal(get().wetland.fruits,1);
     const feed=order(get(),{action:'feedFruit',instanceId:id}),xp=roster().owned[0].xp;
     const result=act(feed);assert.equal(result.wetland.fed.xp,R.trainXp);
     assert.equal(act(feed).replayed,true);assert.equal(get().wetland.fruits,0);
     assert.equal(roster().owned[0].xp,xp+R.trainXp);
     assert.throws(()=>act(order(get(),{action:'feedFruit',instanceId:id})),{code:'WETLAND_EMPTY'});
   }
   if(i===3){
     const egg=roster().eggs.find(e=>e.eggId===r.eggId);
     assert.ok(egg.manual);assert.equal(egg.startedAt,null);assert.equal(egg.id,'seedBaby');
     pet({action:'startHatch',eggId:r.eggId});tick(R.hatchMs);
     assert.equal(pet({action:'hatch',eggId:r.eggId}).hatched.id,'seedBaby');
   }
 }
 assert.equal(get().wetland.next.kind,'medicine');
 assert.deepEqual(score(),{points:280,plays:4,rank:1});
});

test('干巴巴湿地 · 随身个体、本人、站台、活动时刻和所有请求字段都由服务器核对',async t=>{
 const g=setup(t),{a,b,id,act,enter,actors,store,get,saved,depart,collect,tick,week,now,score}=g;
 const req=await activityApi(t,g),post=body=>req(a,'spirits/treasure/action',body);
 const live=actors.get(a.account),cmd=depart(),other=get(b).pets[0].instanceId;
 assert.throws(()=>act(cmd),{code:'WETLAND_COMPASS'});
 g.fixture({compasses:2});const before=saved();
 for(const instanceIds of [[],[id,id],['a','b','c','d','e'],[id,0],null,id,[{}]])
   assert.equal((await post({...cmd,instanceIds})).status,400);
 for(const patch of [{reward:'egg'},{amount:200},{cost:0},{compasses:9},{end:0},{sports:true},{owner:b.account}])
   assert.equal((await post({...cmd,...patch})).status,400);
 for(const patch of [{owner:b.account},{server:2},{scene:'home'},{sessionId:'expired'},{teamId:2},{spiritInteraction:true}]){
   actors.set(a.account,{...live,...patch});assert.equal((await post(cmd)).status,409);
 }
 actors.set(a.account,live);
 assert.equal((await post({...cmd,instanceIds:[other]})).code,'WETLAND_PET');
 assert.deepEqual(saved(),before);
 tick(week+4*day-now()-duration);act(cmd);
 assert.throws(()=>store.updateProfile(a.account,{spirit:'numbMonkey'}),{code:'SPIRIT_NOT_OWNED'});
 const finish=collect();
 assert.equal((await post({...finish,tripId:'another'})).code,'WETLAND_TRIP');
 assert.equal(get(b).wetland.active,null);assert.equal(get(b).wetland.receipt,null);
 tick(duration);enter(a,2);assert.throws(()=>act(finish),{code:'WETLAND_SERVER'});
 enter();assert.equal(act(finish).wetland.receipt.sports,undefined);
 assert.equal(score().points,0);assert.equal(get().wetland.compass.count,0);
});

test('干巴巴湿地 · 孵化预留、满仓、未报名、普通地图与奖励互不覆盖',t=>{
 const {a,id,get,act,depart,collect,fixture,db,tick,pet,roster}=setup(t,{join:false});
 const free=act(order(get(),{action:'start',instanceId:id})).round;
 fixture({compasses:2,wetlandCount:3});
 const p=a.profile(),rows=p.inventory.spirits;
 while(rows.length<R.maxOwned)rows.push({...rows[0],instanceId:'old-pet-'+rows.length,location:'storage'});
 const save=()=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);
 save();
 assert.throws(()=>act(depart()),{code:'SPIRIT_CAPACITY'});assert.equal(get().wetland.compass.count,2);
 rows.pop();save();act(depart());
 assert.throws(()=>pet({action:'buyEgg',id:'dropBaby'}),{code:'SPIRIT_CAPACITY'});
 assert.throws(()=>act(order(get(),{action:'dig',cell:7})),{code:'TREASURE_PET'});
 tick(duration);const res=act(collect());
 assert.equal(res.wetland.receipt.sports,undefined);assert.ok(res.wetland.receipt.eggId);
 assert.equal(roster().eggs.length,1);assert.deepEqual(res.round,free);assert.ok(res.canEarn);
});

test('干巴巴湿地 · 分榜、任务、地图或背包落盘失败，保留整支队伍与原订单',t=>{
 const {a,db,act,win,depart,tick,collect,saved,score,roster}=setup(t);
 a.mission('1014',2);win();win();
 function fail(table,cmd){
  const snapshot=saved();
  db.exec("CREATE TRIGGER no_wetland BEFORE INSERT ON "+table+" BEGIN SELECT RAISE(ABORT,'rollback'); END;");
  assert.throws(()=>act(cmd),/rollback/);db.exec('DROP TRIGGER no_wetland');
  assert.deepEqual(saved(),snapshot);
 }
 const start=depart();fail('spirit_state',start);fail('spirit_treasure',start);
 act(start);tick(duration);
 const end=collect();
 for(const table of ['sports_diamonds','mission_receipts','spirit_state','spirit_treasure'])fail(table,end);
 assert.ok(act(end).wetland.receipt.advanced);assert.equal(score().points,20);assert.equal(roster().owned[0].location,'storage');
});

test('干巴巴湿地 · 窗体核对队员、时长、宝物、来源和经验果的真实回执，拒绝旧单',t=>{
 const {act,depart,tick,collect,fixture,doPet,get,id}=setup(t),window={};
 const script=readFileSync(new URL('../public/legacy/canvas/treasure/wetland.js',import.meta.url),'utf8');
 runInNewContext(script,{window,location:{hash:''},document:{getElementById:()=>({})}});
 const {verify}=window.createWetland({});
 fixture({compasses:2,wetlandCount:2});
 const send=depart(),start=act(send);
 verify(start,send);verify(get());
 for(const change of [s=>s.revision++,s=>s.profile.account='other',s=>s.wetland.active.readyAt++,s=>s.wetland.active.members[0].instanceId='wrong']){
   const s=structuredClone(start);change(s);assert.throws(()=>verify(s,send),/重新读取/);
 }
 tick(duration);
 const cmd=collect(),reward=act(cmd);
 verify(reward,cmd);verify(act(cmd),cmd);
 for(const change of [r=>r.id='wrong',r=>r.collectedAt--,r=>r.sports.source='wrong',r=>r.reward.diamonds++,r=>r.sports.total=0]){
   const s=structuredClone(reward);change(s.wetland.receipt);assert.throws(()=>verify(s,cmd),/重新读取/);
 }
 doPet('carry');
 const use=order(get(),{action:'feedFruit',instanceId:id}),fed=act(use);
 verify(fed,use);assert.throws(()=>verify(fed,{...use,requestId:'wrong'}),/重新读取/);
 assert.throws(()=>verify(fed,cmd),/重新读取/);
});

test('暑期藏宝图 · 先闯关再派遣，旧奖励和两枚暑期蛋共用第四趟，重连或并发不重抽',async t=>{
 const g=setup(t),{a,depart,collect,fixture,get,act,pet,score,saved,roster,win,tick}=g;
 const req=await activityApi(t,g),post=body=>req(a,'spirits/treasure/action',body);
 win();win();
 const ordinary=depart(),summer={...ordinary,eggPool:'summer'},before=saved();
 assert.equal(get().wetland.summer,false);
 assert.equal((await post(summer)).code,'WETLAND_POOL');
 for(const bad of [{eggPool:'seedBaby'},{eggPool:['summer']},{eggPool:null},{eggPool:'frostDrop'},
     {eggPool:'summer',id:'fireflyTorch'},{reward:{kind:'egg'}},{eggPool:'summer',diamonds:200}])
   assert.equal((await post({...ordinary,...bad})).status,400);
 assert.deepEqual(saved(),before);
 fixture({wetlandCount:3});
 assert.equal(get().wetland.summer,true);
 assert.equal(get().wetland.next.id,'seedBaby');
 const sent=await Promise.all([post(summer),post(summer),post(summer)]);
 const run=sent[0].wetland.active;
 assert.equal(sent.filter(r=>r.status===200&&!r.replayed).length,1);
 for(const r of sent){
   assert.deepEqual(r.wetland.active,run);
   assert.equal(r.wetland.summer,false);
   assert.equal(r.wetland.compass.count,0);
   assert.equal(r.wetland.waitingEgg,false);
 }
 assert.equal(run.reward.pool,'summer');assert.equal(run.reward.diamonds,200);
 const species={frostDrop:'冰冰小不点蛋',fireflyTorch:'萤火虫手电蛋'};
 assert.ok(Object.hasOwn(species,run.reward.id));assert.equal(run.reward.name,species[run.reward.id]);
 assert.equal((await post(ordinary)).code,'TREASURE_ID');
 const done=collect(),boot=createStore({filename:g.filename,now:g.now,getLiveActor:k=>g.actors.get(k)});
 try{
   tick(duration-1);
   const retry=boot.spiritTreasureAction(a.account,summer,a.context);
   assert.equal(retry.replayed,true);
   assert.equal(retry.wetland.active.remainingMs,1);
   assert.deepEqual(retry.wetland.active.reward,run.reward);
   assert.throws(()=>boot.spiritTreasureAction(a.account,done,a.context),{code:'WETLAND_EARLY'});
 }finally{boot.close();}
 tick(1);
 assert.equal((await post({...done,eggPool:'summer'})).status,400);
 const back=await Promise.all([post(done),post(done)]);
 assert.equal(back.filter(r=>r.status===200&&!r.replayed).length,1);
 const {receipt:r,waitingEgg,next}=back[0].wetland;
 assert.ok(waitingEgg);assert.equal(next.id,'spring');
 assert.deepEqual(back[1].wetland.receipt,r);assert.deepEqual(run.reward,r.reward);
 const {eggs,owned}=roster();assert.equal(owned[0].location,'storage');
 assert.equal(eggs.length,1);assert.equal(eggs[0].eggId,r.eggId);
 assert.equal(eggs[0].id,r.reward.id);assert.equal(eggs[0].startedAt,null);assert.ok(eggs[0].manual);
 assert.deepEqual(score(),{points:200,plays:1,rank:1});
 pet({action:'startHatch',eggId:r.eggId});tick(R.hatchMs);
 assert.equal(pet({action:'hatch',eggId:r.eggId}).hatched.id,r.reward.id);
 const last=act(done);
 assert.equal(last.replayed,true);assert.equal(last.wetland.waitingEgg,false);
 assert.deepEqual(last.wetland.receipt,r);assert.equal(roster().eggs.length,0);
 assert.equal(score().points,200);
});

test('暑期藏宝图 · 满仓时保留指南针，预留最后一格，落盘失败后原队原蛋仍在',t=>{
 const g=setup(t),{a,fixture,act,depart,get,db,tick,collect,saved,pet,score}=g;
 const profile=a.profile(),rows=profile.inventory.spirits;
 while(rows.length<R.maxOwned)rows.push({...rows[0],location:'storage',instanceId:'old-'+rows.length});
 const save=()=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a.account);
 fixture({compasses:2,wetlandCount:7});save();
 const send={...depart(),eggPool:'summer'},snapshot=saved();
 assert.throws(()=>act(send),{code:'SPIRIT_CAPACITY'});assert.deepEqual(saved(),snapshot);
 rows.pop();save();const {reward}=act(send).wetland.active;
 assert.equal(get().wetland.compass.count,0);
 assert.throws(()=>pet({action:'buyEgg',id:'dropBaby'}),{code:'SPIRIT_CAPACITY'});
 tick(duration);const cmd=collect(),before=saved();
 db.exec("CREATE TRIGGER late_error BEFORE INSERT ON spirit_treasure BEGIN SELECT RAISE(ABORT,'later'); END;");
 assert.throws(()=>act(cmd),/later/);db.exec('DROP TRIGGER late_error');
 assert.deepEqual(saved(),before);assert.equal(score().points,0);
 assert.deepEqual(get().wetland.active.reward,reward);
 assert.deepEqual(act(cmd).wetland.receipt.reward,reward);assert.equal(score().points,200);
});

test('暑期藏宝图 · 兼容未选暑期蛋的旧出发单，核对目标、蛋名、数量和收据',t=>{
 const {get,act,tick,depart,collect,fixture,db,a}=setup(t),window={};
 const script=readFileSync(new URL('../public/legacy/canvas/treasure/wetland.js',import.meta.url),'utf8');
 runInNewContext(script,{window,location:{hash:''},document:{getElementById:()=>({})}});
 const {verify}=window.createWetland({});
 fixture({compasses:2,wetlandCount:3});
 const cmd=depart(),start=act(cmd);
 assert.equal(JSON.parse(db.prepare('SELECT data FROM spirit_treasure WHERE account=?').get(a.account).data).signature,
    JSON.stringify(['depart',cmd.revision,cmd.instanceIds]));
 assert.equal(act(cmd).replayed,true);verify(start,cmd);
 assert.throws(()=>act({...cmd,eggPool:'summer'}),{code:'TREASURE_ID'});
 assert.throws(()=>verify(start,{...cmd,eggPool:'summer'}),/重新读取/);
 for(const change of [r=>r.pool='summer',r=>r.id='fireflyTorch',r=>r.name='未知',r=>r.count=2]){
   const bad=structuredClone(start);change(bad.wetland.active.reward);assert.throws(()=>verify(bad,cmd),/重新读取/);
 }
 tick(duration);const done=collect(),finish=act(done);
 verify(get());verify(finish,done);assert.equal(finish.wetland.receipt.reward.id,'seedBaby');
 for(const id of ['frostDrop','fireflyTorch']){
   const other=structuredClone(start);
   Object.assign(other.wetland.active.reward,{id,name:id==='frostDrop'?'冰冰小不点蛋':'萤火虫手电蛋',pool:'summer'});
   verify(other,{...cmd,eggPool:'summer'});assert.throws(()=>verify(other,cmd),/重新读取/);
 }
 const invalid=structuredClone(finish);
 invalid.wetland.receipt.eggId='missing';
 assert.throws(()=>verify(invalid,done),/重新读取/);
});
