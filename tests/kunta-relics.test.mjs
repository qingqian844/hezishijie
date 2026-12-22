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

test('夏日惊喜 · 旧配方同一件装备，塔战和探险首次普攻才开箱，重发和旧战斗不改伤害',async t=>{
 const {a,p,act,k,tick,patch,body,send,db}=setup(t);
 const itemId='relic:61020023';
 patch({totalXp:3200,journeyStock:{64000009:2,64000008:1}});
 const {crafted}=send(body(itemId));
 act('equip',{instanceId:crafted.instanceId,slot:'talisman'});
 assert.equal(k().loadout.talisman.originalItemId,'61020023');assert.equal(k().relicStock['64000009'],0);
 p.visit('tower1F');
 const start=()=>act('startTower',{targetId:1000}).kunta.tower;
 const next=(b,move='attack')=>({action:'towerTurn',battleId:b.id,targetId:1000,requestId:randomUUID(),turn:b.turn,move});
 let b=start();tick(401);
 b=send(next(b,'focus')).kunta.tower;assert.equal(b.skill,undefined);tick(401);
 const turn=next(b);
 assert.throws(()=>send({...turn,damage:300}));
 const result=send(turn).kunta.tower;
 assert.equal(result.status,'won');assert.equal(result.skill.turn,2);
 assert.ok(result.skill.damage>=15&&result.skill.damage<=300);assert.equal(result.skill.key,'summer-case');
 assert.ok(result.log.some(line=>line.includes('夏日惊喜 +'+result.skill.damage)));
 assert.deepEqual(send(turn).kunta.tower.skill,result.skill);assert.deepEqual(k().tower.skill,result.skill);
 b=start();
 db.prepare("UPDATE kunta_tower_battles SET data=json_remove(data,'$.ownedLoadout.talisman.summerCaseVersion') WHERE account=? AND id=?").run(a,b.id);
 tick(401);const prior=send(next(b)).kunta.tower;
 assert.equal(prior.skill,undefined);assert.equal(prior.enemyHp,Math.max(0,b.enemyHp-Math.max(1,b.combat.attackDamage-b.target.combat.guard)));
 if(prior.status==='active'){tick(401);assert.equal(send(next(prior)).kunta.tower.status,'won');}
 p.visit('boxSchool');b=act('startExpedition',{areaId:1,depth:1,gate:1}).kunta.expedition;tick(401);
 const ex={action:'expeditionTurn',expeditionId:b.id,requestId:randomUUID(),turn:0,move:'attack'};
 const done=send(ex).kunta.expedition;
 assert.equal(done.skill.key,'summer-case');assert.equal(done.skill.turn,1);
 assert.deepEqual(send(ex).kunta.expedition.skill,done.skill);
 assert.throws(()=>send(body(itemId)),{code:'KUNTA_RELIC_OWNED'});
 assert.equal(k().bag.filter(item=>item.itemId===itemId).length,1);
});

test('夏日惊喜 · 伤害上下界、首击限一次，暴击卡只翻倍原攻击，防守与普通法宝不触发',async()=>{
 const {invokeSummerCase,summerCaseId,summerCaseInfo}=await import('../server/kunta-summer-case.mjs');
 const {advanceTowerCombat}=await import('../server/tower-combat-step.mjs');
 const item={itemId:summerCaseId,...summerCaseInfo};
 const sample=()=>({attacks:0,turn:0,ownedLoadout:{talisman:item},status:'active',playerHp:50,enemyHp:900,defends:0,
  target:{name:'守卫',combat:{attackDamage:2,guard:3}},combat:{attackDamage:13},card:{effect:'crit',used:false},log:[],
  rules:{maxTurns:8,defendedDamage:1,defendDamage:1,minTurnMs:400}});
 for(const v of [15,300]){
  const b=sample(),result=invokeSummerCase(b,(min,max)=>{assert.equal(min,15);assert.equal(max,301);return v;});
  assert.equal(result.damage,v);assert.equal(b.skill.damage,v);
 }
 assert.throws(()=>invokeSummerCase(sample(),()=>301));
 const b=sample();
 advanceTowerCombat(b,'defend',1);assert.equal(b.skill,undefined);assert.equal(b.card.used,false);
 advanceTowerCombat(b,'attack',402);const one=structuredClone(b.skill),remaining=b.enemyHp;
 assert.equal(one.turn,2);assert.equal(remaining,900-1-20-one.damage);assert.equal(b.card.used,true);
 advanceTowerCombat(b,'attack',803);assert.equal(b.enemyHp,remaining-10);assert.deepEqual(b.skill,one);
 for(const talisman of [null,{itemId:summerCaseId},{...item,itemId:'festival:ingot'}]){
  const b=sample();b.ownedLoadout={talisman};assert.equal(invokeSummerCase(b),null);
 }
});
