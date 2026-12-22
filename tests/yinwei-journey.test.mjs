import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {journey} from '../server/yinwei-journey-catalog.mjs';

function setup(t){
 const x=sceneActivity(t),{store,db}=x,p=x.player('钢甲学员','midao'),a=p.account;
 const read=()=>store.getJourney(a),me=()=>store.getKunta(a).kunta,revision=()=>me()?.revision??0;
 const lesson=id=>read().chapters.flatMap(c=>c.lessons).find(l=>l.id===id);
 const act=(action,fields={})=>store.kuntaAction(a,{action,requestId:randomUUID(),
   ...(['towerTurn','expeditionTurn','abandon'].includes(action)?{}:{expectedRevision:revision()}),...fields},p.context);
 function enroll(u=p){
  store.yinweiMissionAction(u.account,{action:'guard',missionId:1});
  store.kuntaAction(u.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0},u.context);
 }
 function intro(){
  for(let i=1;i<=8;i++)db.prepare('INSERT INTO yinwei_chapter_completions VALUES(?,?,?,?,?)').run(a,i,randomUUID(),1,x.now());
 }
 function train(){
  p.visit('meditationRoom');
  const trainingId=act('startTraining',{courseId:1}).kunta.dojo.active.id;
  x.tick(3600001);act('claimTraining',{trainingId});
 }
 const body=lesson=>({action:'journeyLesson',lesson,expectedRevision:revision(),requestId:randomUUID(),scene:p.profile().scene,server:1});
 const claim=id=>store.kuntaAction(a,body(id),p.context);
 function play(game,score=1,onEnd){
  const round=store.startReward(a,game);x.tick(round.minDurationMs+1001);onEnd?.();store.claimReward(a,round.ticket,score);
 }
 return {...x,a,p,me,act,read,lesson,train,enroll,intro,body,claim,play};
}

test('original 14 follow-up chapters, 123 entries: complete coverage, no invented IDs or duplicate areas',()=>{
 const all=journey.flatMap(c=>c.lessons);
 assert.deepEqual(journey.map(c=>c.chapter),Array.from({length:14},(_,i)=>i+2));
 assert.deepEqual(all.map(l=>l.id).sort((a,b)=>a-b),Array.from({length:125},(_,i)=>9+i).filter(i=>![36,51].includes(i)));
 assert.equal(all.filter(l=>l.branch).length,15);
 assert.equal(new Set(all.filter(l=>l.rule==='explore'&&l.depth).map(l=>l.key)).size,84);
 assert.ok(all.every(l=>l.goal&&l.name&&l.level&&l.place&&l.destination));
 assert.deepEqual(journey.at(-1).bonus,{id:'64000008',name:'积木块',quantity:10});
});

test('API: read-only locked preview, real training, strict live actor, stale revision, once-only awards and retry',async t=>{
 const {read,enroll,train,body,p,lesson,intro,me,store,...x}=setup(t);
 const req=await activityApi(t,{...x,store});
 assert.equal((await req(null,'kunta/journey')).status,401);
 const before=await req(p,'kunta/journey');
 assert.equal(before.status,200);assert.equal(before.enrolled,false);assert.equal(before.max,123);
 assert.ok(before.chapters.every(c=>!c.open&&c.lessons.every(l=>l.status==='locked')));
 assert.equal(me(),null);
 enroll();assert.throws(()=>store.kuntaAction(p.account,body(9),p.context),{code:'JOURNEY_LOCKED'});
 intro();assert.equal(lesson(9).status,'active');assert.equal(lesson(10).status,'locked');assert.equal(lesson(21).status,'active');
 const post=b=>req(p,'kunta/action',b);
 assert.equal((await post({...body(9),proof:true})).status,400);
 assert.equal((await post(body(9))).status,409);
 assert.equal((await post(body(10))).status,409);
 train();const b=body(9),start=me();
 assert.equal(lesson(9).status,'ready');
 for(const bad of [{expectedRevision:0},{scene:'midao'},{server:2},{lesson:36},{lesson:51}])
   assert.equal((await post({...b,...bad})).status,409);
 assert.throws(()=>store.kuntaAction(p.account,b,{sessionId:'offline'}),{code:'JOURNEY_LOCATION'});
 const r=await post(b);assert.equal(r.status,200);assert.equal(r.replayed,false);
 assert.deepEqual(r.lessonReceipt,{chapter:2,lesson:9,name:'修身养性',xpAdded:50,bonus:null});
 assert.equal(r.journey.cleared,1);assert.equal(lesson(10).status,'active');
 assert.equal((await post(b)).replayed,true);
 assert.equal((await post(body(9))).status,409);
 assert.equal((await post({...b,lesson:21})).status,409);
 assert.equal(me().totalXp,start.totalXp+50);
 assert.equal(read().revision,start.revision+1);
 const other=x.player('旁观者','meditationRoom');
 assert.equal((await req(other,'kunta/journey')).cleared,0);
 assert.equal(JSON.stringify(store.getPublicKunta(p.account)).includes('journey'),false);
});

test('food & pinball branches need valid local positive settlements; changing rooms, zero and duplicate plays never count twice',t=>{
 const {db,play,p,enroll,intro,lesson,claim,a}=setup(t);
 enroll();intro();
 play('jiaozi',1,()=>p.visit('nongshe'));play('jiaozi',0);play('jiaozi',1,()=>p.visit('gamehall'));
 assert.equal(lesson(22).status,'active');assert.equal(lesson(23).status,'active');
 play('pinball');assert.equal(lesson(23).status,'ready');claim(23);
 p.visit('nongshe');play('jiaozi');claim(22);play('jiaozi');play('jiaozi');
 assert.equal(lesson(9).status,'active');
 assert.deepEqual(db.prepare('SELECT game,n FROM journey_game_counts WHERE account=? ORDER BY game').all(a).map(r=>[r.game,r.n]),
  [['jiaozi',2],['pinball',1]]);
});

// Give this account a finished tutorial, two auxiliary pieces and two existing social records.
// All 20 tower goals, 86 expedition goals, dojo, sparring, mini-games and grants run through real actions.
test('every entry is attainable: finish all fifteen chapters, spend a leaf, collect all main and optional rewards',t=>{
 const {read,lesson,act,claim,enroll,intro,me,train,play,now,tick,player,p,db,a,store}=setup(t);
 const target=player('隐卫同门','midao');enroll(target);enroll();intro();
 // Existing weapon budget plus admission for keepers on floors 1–8.
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',13875,'$.secretOrders',?) WHERE account=?").run(20+20+30+40+50+60+70+80+90,a);
 const equip=db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)');
 for(const [slot,code] of ['local:stamina-charm','local:agility-charm'].entries()){
  const instanceId=randomUUID();equip.run(a,instanceId,code,randomUUID());act('equip',{instanceId,slot});
 }
 db.prepare('INSERT INTO yard_events VALUES(?,?,?,?,?)').run(a,target.account,1,'weed1',now());
 const duel=randomUUID();
 db.prepare('INSERT INTO yinwei_duels VALUES(?,?,?,?,?,?,?,?,?)').run(duel,a,target.account,1,'meditationRoom','completed','{}',now(),now());
 db.prepare('INSERT INTO yinwei_duel_completions VALUES(?,?,?,?,?,?)').run(duel,a,target.account,randomUUID(),'draw',now());
 train();train();
 const {day,venue}=store.getSparring(a,{target:target.account}).visit;
 const spar=act('spar',{day,server:1,target:target.account,mode:'recruit',opponent:target.account,opponentRevision:venue.kunta.revision});
 assert.ok(spar.sparring.titleWon);
 p.visit('tower1F');
 for(let i=0;i<2;i++)act('temper',{instanceId:me().loadout.weapon.instanceId,scene:'tower1F',server:1});
 p.visit('nongshe');play('jiaozi');play('jiaozi');p.visit('gamehall');play('pinball');play('pinball');
 function win(l){
  if(l.rule==='tower'){
   const via=l.id&&lesson(l.id).via;
   if(via){
    assert.equal(via.floor,me().towerProgress.floor);
    assert.equal(via.target,999+5*via.floor);
    assert.ok(via.floor<Number(l.destination[5]));
    win({...via,rule:'tower'});
    assert.equal(me().towerProgress.floor,via.floor+1);
    return win(l);
   }
  }
  const targetId=l.target,areaId=l.target;
  p.visit(l.destination);tick(5400000);
  if(l.rule==='tower'){
   let b=act('startTower',{targetId}).kunta.tower;
   while(b.status==='active'){
    tick(401);b=act('towerTurn',{battleId:b.id,targetId,turn:b.turn,move:'attack'}).kunta.tower;
   }
   assert.equal(b.status,'won','tower '+targetId);return;
  }
  const hat={blackHole:'space',deepSea:'shark'}[l.destination];
  if(hat){
   const u=p.profile();u.inventory.caps=[[hat,'装备',0]];u.outfit.hat=hat;
   db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(u),a);
  }
  let b=act('startExpedition',{areaId,depth:l.depth,gate:l.depth?1:0}).kunta.expedition;
  while(b.status==='active'){
   tick(401);b=act('expeditionTurn',{expeditionId:b.id,turn:b.turn,move:'attack'}).kunta.expedition;
  }
  assert.equal(b.status,'won','explore '+l.key);
 }
 const leaves=()=>p.profile().inventory.items.filter(i=>i[1]==='60040005').length;
 for(const ch of journey){
  assert.equal(read().chapters[ch.chapter-2].open,true);
  const main=ch.lessons.filter(l=>!l.branch);
  for(const l of main){
   if(['tower','explore'].includes(l.rule))win(l);
   assert.equal(lesson(l.id).status,'ready',l.rule+' #'+l.id);
   const r=claim(l.id).lessonReceipt;
   assert.deepEqual(r.bonus,l===main.at(-1)?ch.bonus:null);assert.equal(r.xpAdded,0);
   assert.equal(lesson(l.id).status,'completed');
  }
  assert.equal(read().chapters[ch.chapter-2].paid,true);
 }
 assert.equal(leaves(),15);
 p.visit('meditationRoom');act('useTonic',{itemId:'60040005'});assert.equal(leaves(),14);
 for(const l of journey.flatMap(c=>c.lessons).filter(l=>l.branch)){
  if(['tower','explore'].includes(l.rule)&&lesson(l.id).status==='active')win(l);
  assert.equal(lesson(l.id).status,'ready',l.rule+' #'+l.id);
  assert.equal(claim(l.id).lessonReceipt.bonus,null);
 }
 assert.equal(read().cleared,123);assert.equal(me().completedLessons,123);
 assert.equal(read().stock['64000004'],56);assert.equal(read().stock['61020002'],15);
 assert.throws(()=>claim(133),{code:'JOURNEY_DONE'});
 assert.equal(read().stock['64000008'],46);
});

test('fully completed pre-ledger lessons unlock chapter two, without minting previous grants',t=>{
 const {enroll,me,read,a,db,p,now}=setup(t);enroll();
 const k=me(),profile=p.profile();
 const old=JSON.parse(db.prepare('SELECT data FROM yinwei_mission_state WHERE account=?').get(a).data);
 old.index=8;old.completed=Array.from({length:8},(_,i)=>({id:i+1,receiptId:randomUUID(),completedAt:now()}));
 const set=()=>db.prepare('UPDATE yinwei_mission_state SET data=? WHERE account=?').run(JSON.stringify(old),a);
 set();assert.equal(read().chapters[0].open,true);assert.deepEqual(me(),k);assert.deepEqual(p.profile(),profile);
 old.completed[7].id=7;set();assert.equal(read().chapters[0].open,false);
});

test('第二章怪物悬赏令：完成并交令可替代齿轮怪，不提前发章节经验',t=>{
 const {a,p,store,act,enroll,intro,lesson,train,claim,tick}=setup(t);
 enroll();intro();train();claim(9);
 const desk=()=>store.getBounty(a,p.context).bounty;
 const row=desk().rows[0],take=action=>store.bountyAction(a,{action,id:row.id,requestId:randomUUID(),ticket:desk().ticket},p.context);
 take('accept');assert.equal(lesson(10).status,'active');p.visit(row.scene);
 let b=act('startExpedition',{areaId:row.id,depth:1,gate:1}).kunta.expedition;
 while(b.status==='active'){
  tick(501);b=act('expeditionTurn',{expeditionId:b.id,turn:b.turn,move:'attack'}).kunta.expedition;
 }
 assert.equal(lesson(10).status,'active');
 p.visit('meditationRoom');take('collect');
 assert.equal(lesson(10).status,'ready');assert.equal(claim(10).lessonReceipt.lesson,10);
 assert.equal(lesson(11).status,'active');
});
