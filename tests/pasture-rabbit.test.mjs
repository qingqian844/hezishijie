import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {KUNTA_RULES as rules} from '../server/kunta-catalog.mjs';

function pasture(t){
 const x=sceneActivity(t),{store,tick}=x,p=x.player('牧场小队','midao'),a=p.account;
 const get=()=>store.getKunta(a).kunta;
 const act=(body,ctx=p.context)=>store.kuntaAction(a,{requestId:randomUUID(),...body},ctx);
 store.yinweiMissionAction(a,{action:'guard',missionId:1});act({action:'enroll',expectedRevision:0});
 const enter=()=>({action:'startRabbit',scene:'5',server:1,envoy:!!get().towerEnvoyUntil,confirmed:true,expectedRevision:get().revision,requestId:randomUUID()});
 const turn=b=>({action:'expeditionTurn',move:'attack',turn:b.turn,expeditionId:b.id,requestId:randomUUID()});
 const join=()=>{
  p.visit('4');
  const {trial:{ticket,day,slot}}=store.getDreamTrial(a,p.context);
  store.dreamTrialAction(a,{action:'claim',ticket,slot,day,confirmed:true,requestId:randomUUID()},p.context);
  p.visit('5');
 };
 const win=(b=act(enter()).kunta.expedition)=>{
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<12);tick(550);last=turn(b);b=act(last).kunta.expedition;
  }
  assert.equal(b.status,'won');
  return {r:b.receipt,last};
 };
 p.visit('5');
 return {...x,p,a,act,get,enter,turn,join,win};
}
test('小庄兔子 · 核对本人的体验档位、同房同站、当前版本和确认，不能给自己填奖励',t=>{
 const {a,get,p,act,enter,turn,join,actors}=pasture(t);
 assert.equal(get().rabbit.first,null);
 assert.throws(()=>act({...enter(),envoy:true}),{code:'EXPEDITION_RABBIT_CHANGED'});
 join();
 for(const patch of [{xp:200},{areaId:0},{card:2}])
  assert.throws(()=>act({...enter(),...patch}),{code:'KUNTA_FIELDS'});
 assert.throws(()=>act({...enter(),confirmed:false}),{code:'EXPEDITION_RABBIT'});
 assert.throws(()=>act({...enter(),server:2}),{code:'EXPEDITION_SCENE'});
 assert.throws(()=>act({...enter(),expectedRevision:0}),{code:'KUNTA_REVISION'});
 assert.throws(()=>act(enter(),{}),{code:'EXPEDITION_PRESENCE'});
 p.visit('ranch');assert.throws(()=>act(enter()),{code:'EXPEDITION_SCENE'});p.visit('5');
 const request=enter(),b=act(request).kunta.expedition;
 assert.equal(act(request).kunta.expedition.id,b.id);
 assert.throws(()=>act(enter()),{code:'KUNTA_BUSY'});
 for(const change of [{server:2},{scene:'ranch'},{teamId:1},{owner:'7512410'}]){
  p.visit('5');Object.assign(actors.get(a),change);
  assert.throws(()=>act(turn(b)),{code:'EXPEDITION_PRESENCE'});
 }
 p.visit('5');assert.equal(get().expedition.turn,0);
 assert.throws(()=>act(turn(b),{}),{code:'EXPEDITION_PRESENCE'});
 const r=act({action:'leaveExpedition',expeditionId:b.id}).kunta.expedition.receipt;
 assert.equal(r.outcome,'abandoned');assert.equal(r.xpAdded,0);assert.equal(get().rabbit.first,null);
});
test('首胜 200 经验，与精力、补给卡、爬塔、探险、运气和周赛分开，重试和重玩都不重复加',t=>{
 const {a,get,p,act,enter,join,store,win,db}=pasture(t);join();
 const card=()=>({itemId:'60000001',scene:'5',server:1,expectedRevision:get().revision});
 act({action:'claimEnvoyCard',...card(),confirmed:true});act({action:'switchCard',...card()});
 const before=get(),wallet=p.profile(),first=enter(),battle=act(first).kunta.expedition;
 assert.equal(before.supplies.active.factor,2);assert.equal(battle.rules.energy,0);assert.equal(battle.card,undefined);
 const {r,last}=win(battle);
 assert.equal(r.key,'event:rabbit');assert.equal(r.first,true);assert.equal(r.xpAdded,200);
 assert.equal(get().level,2);assert.equal(get().rabbit.first.id,r.id);
 assert.equal(act(last).replayed,true);
 assert.equal(act(first).kunta.expedition.receipt.id,r.id);
 const again=win().r;
 assert.equal(again.first,false);assert.equal(again.xpAdded,0);
 const k=get();assert.equal(k.totalXp,200);assert.equal(k.rabbit.first.id,r.id);
 assert.deepEqual(k.supplies,before.supplies);assert.equal(k.dojo.energy,before.dojo.energy);
 assert.deepEqual(k.explored,before.explored);assert.deepEqual(k.towerProgress,before.towerProgress);
 assert.equal(k.secretOrders,before.secretOrders);assert.equal(p.profile().coins,wallet.coins);
 for(const key of ['itemId','material','sports','cardUsed','bounty','nianPoints','fortune','mask','raid'])assert.ok(!r[key]);
 assert.equal(store.getPublicKunta(a).rabbit,undefined);
 assert.equal(db.prepare("SELECT count(*) n FROM kunta_events WHERE account=? AND source_kind='expedition' AND json_extract(payload,'$.first')=1").get(a).n,1);
});
test('中途到期按开战时档位结算，离场、超时无首胜，再开要确认新档位',t=>{
 const {get,p,join,enter,act,win,tick,now}=pasture(t);join();
 let b=act(enter()).kunta.expedition;
 p.visit('5',2);assert.equal(get().expedition.status,'scope-left');p.visit('5');
 b=act(enter()).kunta.expedition;
 tick(b.expiresAt-now());assert.equal(get().expedition.status,'expired');assert.equal(get().rabbit.first,null);
 tick(get().towerEnvoyUntil-now()-20);
 const {r}=win();assert.equal(r.xpAdded,200);assert.equal(r.rabbitEnvoy,true);assert.equal(get().towerEnvoyUntil,undefined);
 assert.throws(()=>act({...enter(),envoy:true}),{code:'EXPEDITION_RABBIT_CHANGED'});
 assert.equal(get().totalXp,200);
});
test('普通隐卫获 100，先领普通奖励再体验密使也不能重复领或补差额',t=>{
 const {get,win,join,act,enter}=pasture(t);
 const {r}=win();assert.equal(r.rabbitEnvoy,false);assert.equal(r.xpAdded,100);assert.equal(get().level,2);
 const prior=enter();join();
 assert.throws(()=>act(prior),{code:'EXPEDITION_RABBIT_CHANGED'});
 assert.equal(win().r.xpAdded,0);assert.equal(get().totalXp,100);assert.equal(get().rabbit.first.envoy,false);
});
test('接近满级只补到上限，HTTP 两次同回合请求共享首胜收据',async t=>{
 const g=pasture(t),{join,db,a,p,get,enter,turn,tick}=g;join();
 const max=Array.from({length:rules.maxLevel-1},(_,n)=>rules.xpBase+n*rules.xpPerLevel).reduce((a,b)=>a+b);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.totalXp',?) WHERE account=?").run(max-17,a);
 const api=await activityApi(t,g),post=body=>api(p,'kunta/action',body);
 let b=(await post(enter())).kunta.expedition;
 while(b.status==='active'){
  tick(600);const request=turn(b),both=await Promise.all([post(request),post(request)]);
  assert.deepEqual(both.map(v=>v.status),[200,200]);assert.equal(both.filter(v=>v.replayed).length,1);
  b=both[0].kunta.expedition;assert.deepEqual(b.receipt,both[1].kunta.expedition.receipt);
 }
 assert.equal(b.receipt.xpAdded,17);assert.equal(get().totalXp,max);assert.equal(get().rabbit.first.xpAdded,17);
});
