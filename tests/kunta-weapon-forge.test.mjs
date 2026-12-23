import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {kuntaCatalog} from '../server/kunta-catalog.mjs';
import counter from './helpers/scene-counter.cjs';

const broom='local:witch-broom',badge='weapon-broom';
function forge(t){
 const x=sceneActivity(t),{store,db,player,tick}=x;
 const p=player('青铜匠','midao'),a=p.account;
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 const k=()=>store.getKunta(a).kunta;
 const own=id=>k().bag.filter(item=>item.itemId===id);
 const send=body=>store.kuntaAction(a,body,p.context);
 const act=(action,data={})=>send({action,requestId:randomUUID(),expectedRevision:k()?.revision??0,...data});
 act('enroll');
 const wall=()=>store.getMedals(a,p.context).wall;
 const row=(id=badge)=>wall().rows.find(m=>m.id===id);
 const claim=(id=badge)=>store.medalsAction(a,{id,action:'claim',ticket:wall().ticket,requestId:randomUUID()},p.context);
 const body=(itemId=broom)=>({action:'craftWeapon',itemId,confirmed:true,instanceId:own(itemId)[0]?.instanceId??null,
  expectedRevision:k().revision,requestId:randomUUID(),scene:p.profile().scene,server:p.profile().server});
 function train(){
  p.visit('meditationRoom');
  const id=act('startTraining',{courseId:1}).kunta.dojo.active.id;
  tick(3600000);
  act('claimTraining',{trainingId:id});
 }
 function mission(){
  p.visit('midao');
  const doIt=data=>store.yinweiMissionAction(a,{requestId:randomUUID(),...data}).yinweiMissions.battle;
  let b=doIt({action:'startBattle',missionId:1,weapon:'bamboo'});
  while(b.status==='active'){
   tick(405);
   b=doIt({action:'turn',battleId:b.battleId,turn:b.turn,move:'attack'});
  }
  const completion=store.yinweiMissionAction(a,{action:'complete',missionId:1});
  return completion.yinweiMissions.completed[0].reward;
 }
 return {...x,db,p,a,k,own,send,act,wall,row,claim,body,train,mission};
}

test('合成女巫扫把 · 训练材料足额才扣，断线重放一次，任务后到保留同一件和其他奖励',async t=>{
 const x=forge(t),{p,a,store,own,send,k,row,body,act,train,mission,claim}=x;
 const api=await activityApi(t,x);
 assert.throws(()=>send(body()),{code:'KUNTA_RELIC_COST'});
 assert.throws(()=>claim(),{code:'MEDAL_CLAIM'});
 train();
 const cmd=body(),before=k();
 assert.equal(before.dojo.bands,5);assert.equal(before.dojo.mud,1);
 assert.throws(()=>store.kuntaAction(a,cmd),{code:'KUNTA_RELIC_LOCATION'});
 for(const patch of [{itemId:'local:wood'},{itemId:'relic:61020001'},{confirmed:false},{costs:[]},{award:true},{instanceId:1}]){
  assert.throws(()=>send({...cmd,...patch}),{code:'KUNTA_FIELDS'});
 }
 for(const patch of [{scene:'1'},{server:2},{expectedRevision:0},{instanceId:'missing-instance'}])assert.throws(()=>send({...cmd,...patch}));
 assert.deepEqual(k(),before);
 const responses=await Promise.all([1,2].map(()=>api(p,'kunta/action',cmd)));
 assert.ok(responses.every(r=>r.status===200));assert.equal(responses.filter(r=>r.replayed).length,1);
 const {crafted}=responses[0];assert.equal(crafted.reforged,false);
 assert.deepEqual(crafted.costs,[['64000001',2],['64000002',1]]);
 assert.deepEqual(k().forgedWeapons,[broom]);assert.equal(k().dojo.bands,3);assert.equal(k().dojo.mud,0);
 assert.equal(k().loadout.weapon.name,'修炼木剑');assert.equal(own(broom).length,1);
 assert.equal(row().eligible,true);assert.equal(row().owned,false);
 assert.throws(()=>send(body()),{code:'KUNTA_FORGED'});
 claim();assert.equal(row().owned,true);
 act('equip',{slot:'weapon',instanceId:crafted.instanceId});
 const equipped=own(broom);
 const reward=mission();
 assert.equal(reward.xpAdded,100);assert.equal(reward.ordersAdded,20);
 assert.deepEqual(reward.itemsGranted,[]);
 assert.deepEqual(reward.retainedItem,{itemId:broom,name:'女巫扫把'});
 assert.deepEqual(own(broom),equipped);
 assert.equal(k().loadout.weapon.instanceId,crafted.instanceId);
 assert.equal(row().owned,true);
});

test('先做地鼠任务没有勋章 · 重铸前核对原装备，佩戴状态、耐久和旧回执不变',t=>{
 const {p,store,db,a,body,mission,train,own,send,act,k,claim,row}=forge(t);
 const reward=mission();
 assert.deepEqual(reward.itemsGranted,[{itemId:broom,name:'女巫扫把'}]);
 assert.equal(row().eligible,false);assert.throws(()=>claim(),{code:'MEDAL_CLAIM'});
 const [{instanceId}]=own(broom);
 act('equip',{instanceId,slot:'weapon'});
 train();
 const cmd=body(),initial=own(broom),before=k();
 assert.throws(()=>send({...cmd,instanceId:null}),{code:'KUNTA_WEAPON_CHANGED'});
 db.exec("CREATE TRIGGER forge_failure BEFORE INSERT ON kunta_events WHEN NEW.source_kind='craftWeapon' BEGIN SELECT RAISE(ABORT,'no forge'); END");
 assert.throws(()=>send(cmd),/no forge/);assert.deepEqual(k(),before);assert.equal(row().eligible,false);
 db.exec('DROP TRIGGER forge_failure');
 const r=send(cmd);assert.equal(r.crafted.reforged,true);assert.equal(r.crafted.instanceId,instanceId);
 assert.deepEqual(own(broom),initial);assert.deepEqual(k().loadout,before.loadout);
 assert.equal(k().totalXp,before.totalXp);assert.equal(k().secretOrders,before.secretOrders);
 assert.equal(send(cmd).replayed,true);assert.equal(k().dojo.bands,3);assert.equal(row().eligible,true);
 assert.deepEqual(store.getYinweiMissions(a).yinweiMissions.completed[0].reward,reward);
 assert.ok(!JSON.stringify(store.getPublicPlayer(a,a).user).includes('forgedWeapons'));
 p.visit('1',2);assert.throws(()=>send(cmd),{code:'KUNTA_RELIC_LOCATION'});
});

test('七种有出处的法宝 · 认旧合成回执，认原装备ID，其他配方和活动发放不计',t=>{
 const {a,p,db,act,k,body,send,row,wall,claim}=forge(t);
 p.visit('meditationRoom');
 const all=kuntaCatalog().relics;
 const recipes=all.weaponRecipes;
 assert.deepEqual(recipes.map(r=>r.name),['女巫扫把','吃剩的年糕','巧克力围棋','饼干跳棋','糖果军棋','夏日惊喜','幽灵糖果','鬼脸南瓜']);
 const stock=Object.fromEntries(all.materials.map(m=>[m.itemId,30]));
 db.prepare(`UPDATE kunta_state SET data=json_set(data,'$.totalXp',3200,'$.journeyStock',json(?),
   '$.dojo',json('{"bands":30,"mud":30}')) WHERE account=?`).run(JSON.stringify(stock),a);
 const regular=itemId=>act('craftRelic',{scene:'meditationRoom',server:1,itemId});
 regular('relic:61020000');assert.deepEqual(k().forgedWeapons,[]);
 for(const {itemId,medal,costs} of recipes.slice(1)){
  assert.equal(row(medal).eligible,false);assert.equal(row(medal).owned,false);
  const r=regular(itemId);assert.deepEqual(r.crafted.costs,costs);
  assert.equal(row(medal).eligible,true);assert.throws(()=>send(body(itemId)),{code:'KUNTA_FORGED'});
  claim(medal);
  assert.match(readFileSync('public/legacy/canvas/medals/'+medal+'.svg','utf8'),/viewBox="0 0 100 112"/);
 }
 assert.equal(wall().rows.filter(r=>r.source==='weapon'&&r.owned).length,7);
 assert.equal(row().eligible,false);
});

test('武器勋章 · 活动取得夏日惊喜需重铸，不重复发放或改动勇气之翼',t=>{
 const {a,p,db,own,act,k,body,send,row,store}=forge(t);
 p.visit('meditationRoom');
 const id='relic:61020023',instance=randomUUID();
 db.prepare(`UPDATE kunta_state SET data=json_set(data,'$.totalXp',3200,'$.journeyStock',json('{"64000008":1,"64000009":2}')) WHERE account=?`).run(a);
 db.prepare("INSERT INTO kunta_items VALUES(?,?,?,'summer-case:reward')").run(a,instance,id);
 assert.equal(row('weapon-61020023').eligible,false);
 act('equip',{slot:'talisman',instanceId:instance});
 const profile=p.profile(),weapon=own(id),before=store.getSports(a,p.context).sports;
 assert.throws(()=>act('craftRelic',{itemId:id,scene:'meditationRoom',server:1}),{code:'KUNTA_RELIC_OWNED'});
 assert.equal(send(body(id)).crafted.reforged,true);
 assert.equal(row('weapon-61020023').eligible,true);assert.deepEqual(own(id),weapon);
 assert.equal(k().relicStock['64000009'],0);assert.equal(k().relicStock['64000008'],0);
 assert.deepEqual(p.profile(),profile);assert.deepEqual(store.getSports(a,p.context).sports,before);
});

test('武器勋章册 · 只向手中配方导航，有资格后才出现领取入口',async t=>{
 const {p,store,a,train,body,send}=forge(t);
 const show=async()=>{
  const ui=counter('medals',p.profile().scene,'',{},p.profile());
  await ui.reply(store.getMedals(a,p.context));ui.btn('武器勋章').click();return ui;
 };
 train();const preview=await show();
 assert.equal(preview.btn('领取女巫扫把武器勋章'),undefined);
 preview.btn('去合成女巫扫把').click();
 assert.equal(preview.messages.at(-1).destination,'weapon-broom');
 send(body());
 const ui=await show();ui.btn('领取女巫扫把武器勋章').click();
 assert.equal(ui.requests.at(-1).body.id,badge);
});
