import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

function setup(t){
 const x=sceneActivity(t),{store,db}=x,p=x.player('青苹果','midao'),a=p.account;
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const k=()=>store.getKunta(a).kunta;
 const send=b=>store.kuntaAction(a,b,p.context);
 const act=(action,data={})=>send({action,requestId:randomUUID(),...(['expeditionTurn','abandon'].includes(action)?{}:{expectedRevision:k()?.revision??0}),...data});
 const body=(itemId='relic:61020000')=>({action:'craftRelic',itemId,scene:p.profile().scene,server:1,requestId:randomUUID(),expectedRevision:k().revision});
 act('enroll');
 function train(){
  p.visit('meditationRoom');const trainingId=act('startTraining',{courseId:1}).kunta.dojo.active.id;
  x.tick(3600000);act('claimTraining',{trainingId});
 }
 function patch(data){
  const old=JSON.parse(db.prepare('SELECT data FROM kunta_state WHERE account=?').get(a).data);
  db.prepare('UPDATE kunta_state SET data=? WHERE account=?').run(JSON.stringify({...old,...data}),a);
 }
 return {...x,p,a,k,send,act,body,train,patch};
}

test('new gear recipes: use real training stock, preview before confirmation, retry and equip into private and public slots',async t=>{
 const x=setup(t),{train,body,k,p,act,send,store,a}=x,request=await activityApi(t,x);
 const post=b=>request(p,'kunta/action',b);
 assert.equal((await post(body())).status,409);
 train();const before=k(),b=body(),profile=p.profile();
 for(const patch of [{orders:0},{costs:[]},{quantity:5},{itemId:'relic:61020005'}])assert.equal((await post({...b,...patch})).status,400);
 for(const patch of [{scene:'tower1F'},{server:2},{expectedRevision:0},{itemId:'relic:61020069'}])
  assert.equal((await post({...b,...patch})).status,409);
 assert.throws(()=>store.kuntaAction(a,b),{code:'KUNTA_RELIC_LOCATION'});
 assert.deepEqual(k(),before);
 const receipt=await post(b);assert.equal(receipt.status,200);assert.equal(receipt.replayed,false);
 const {itemId,instanceId,costs}=receipt.crafted;
 assert.equal(itemId,b.itemId);assert.deepEqual(costs,[['64000001',2]]);
 assert.equal(k().dojo.bands,before.dojo.bands-2);assert.equal(k().relicStock['64000001'],k().dojo.bands);
 assert.equal(k().bag.at(-1).equippedSlot,null);assert.equal(k().bag.at(-1).name,'嘎嘣花生');
 assert.equal((await post(b)).replayed,true);
 assert.throws(()=>send(body()),{code:'KUNTA_RELIC_OWNED'});
 assert.throws(()=>send({...b,itemId:'relic:61020001'}),{code:'KUNTA_REQUEST_CONFLICT'});
 assert.deepEqual(k(),receipt.kunta);assert.deepEqual(p.profile(),profile);
 assert.throws(()=>act('equip',{instanceId,slot:'talisman'}),{code:'KUNTA_ITEM_TYPE'});
 act('equip',{instanceId,slot:0});assert.equal(k().stamina,before.stamina+2);
 const pub=store.getPublicKunta(a);
 assert.equal(pub.loadout.auxiliary[0].itemId,itemId);
 for(const word of ['instanceId','relicStock','journeyStock','relicUsed',instanceId])assert.ok(!JSON.stringify(pub).includes(word));
 assert.ok(send(b).kunta.loadout.auxiliary[0]);
});

test('three craft materials for first clear only; crafting an album relic leaves the album and XP intact',t=>{
 const {p,act,k,tick,train,body,send}=setup(t);train();p.visit('boxSchool');
 function win(){
  let b=act('startExpedition',{areaId:1,depth:1,gate:1}).kunta.expedition;
  while(b.status==='active'){
   tick(401);b=act('expeditionTurn',{expeditionId:b.id,turn:b.turn,move:'attack'}).kunta.expedition;
  }
  return b.receipt;
 }
 assert.deepEqual(win().material,{name:'糖果纸',quantity:3});
 assert.equal(win().material,undefined);assert.equal(k().relicStock['64000003'],3);
 const item='relic:61020008';assert.throws(()=>send(body(item)),{code:'KUNTA_RELIC_LEVEL'});
 for(let i=0;i<7;i++)train();
 const prior=k();const {crafted}=send(body(item));
 assert.equal(k().relicStock['64000003'],1);assert.deepEqual(k().explored,prior.explored);assert.equal(prior.totalXp,k().totalXp);
 act('equip',{slot:'talisman',instanceId:crafted.instanceId});
 assert.equal(k().loadout.talisman.name,'巧克力围棋');assert.equal(k().agility,prior.agility+1);
});

test('all 45 items fit finite album + chapter + training supplies; no repeated play or introductory rewards needed for album pieces',t=>{
 const {k,patch,send,body,store,db,a}=setup(t),catalog=store.kuntaCatalog(),{recipes,materials}=catalog.relics;
 const explored=Object.fromEntries(catalog.expeditions.areas.filter(r=>!r.field).flatMap(r=>r.stages.map(stage=>[stage.key,{itemId:stage.itemId}])));
 assert.equal(Object.keys(explored).length,84);
 const journeyStock={'61020002':15,'61020044':15};
 patch({totalXp:13875,dojo:{bands:20,mud:10},explored,journeyStock});
 assert.equal(recipes.length,45);assert.equal(new Set(recipes.map(r=>r.itemId)).size,45);
 for(const m of materials.filter(m=>!['64000001','64000002'].includes(m.itemId)))assert.ok(k().relicStock[m.itemId]>0);
 for(const r of recipes){
  const relic=catalog.items.find(i=>i.itemId===r.itemId);
  assert.ok(['talisman','auxiliary'].includes(relic.type));
  assert.equal(relic.itemId,'relic:'+relic.originalItemId);
  const svg=readFileSync('public/legacy/canvas/yinwei/assets/relics/'+relic.originalItemId+'.svg','utf8');
  assert.match(svg,/viewBox="0 0 64 64"/);assert.doesNotMatch(svg,/\b(?:href|script|image|foreignObject|onload)\b/);
  const x=send(body(r.itemId));assert.equal(x.crafted.itemId,r.itemId);
 }
 assert.equal(k().bag.length,47);assert.equal(k().dojo.mud,0);
 assert.equal(k().relicStock['61020002'],0);assert.equal(store.getJourney(a).stock['61020044'],0);
 assert.deepEqual(k().explored,explored);
 assert.equal(db.prepare("SELECT count(*) n FROM kunta_events WHERE account=? AND source_kind='craftRelic'").get(a).n,45);
});

test('active combat blocks crafting; failed event rolls back materials and instance, same intent remains safe',t=>{
 const {train,k,act,body,send,db}=setup(t);train();train();
 const b=act('startPractice').kunta.practice;assert.throws(()=>send(body()),{code:'KUNTA_BUSY'});
 act('abandon',{battleId:b.id});const initial=k(),make=body('relic:61020001');
 db.exec("CREATE TRIGGER block_relic BEFORE INSERT ON kunta_events WHEN NEW.source_kind='craftRelic' BEGIN SELECT RAISE(ABORT,'test interruption');END");
 assert.throws(()=>send(make),/test interruption/);assert.deepEqual(k(),initial);
 db.exec('DROP TRIGGER block_relic');send(make);assert.equal(k().dojo.mud,0);
});
