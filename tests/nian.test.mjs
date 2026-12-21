import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';

function start(t){
 const x=sceneActivity(t),{store,tick}=x,p=x.player('舞狮人','midao'),a=p.account;
 const get=()=>store.getKunta(a).kunta,view=()=>store.getFortune(a,p.context).fortune;
 const act=(body,ctx=p.context)=>store.kuntaAction(a,{requestId:randomUUID(),...body},ctx);
 const enter=()=>({action:'startNian',scene:p.profile().scene,server:1,expectedRevision:get().revision,requestId:randomUUID()});
 const fight=(b,move='attack')=>{
  let request;
  while(b.status==='active'){
   assert.ok(b.turn<60);tick(501);
   request={action:'expeditionTurn',requestId:randomUUID(),move,expeditionId:b.id,turn:b.turn};
   b=act(request).kunta.expedition;
  }
  return {last:request,receipt:b.receipt};
 };
 const dungeon=(areaId=1)=>fight(act({action:'startExpedition',areaId,depth:1,gate:1,expectedRevision:get().revision}).kunta.expedition).receipt;
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 act({action:'enroll',expectedRevision:0});
 p.visit('boxSchool');
 return {...x,p,a,get,view,act,enter,fight,dungeon};
}

test('计分副本三胜保底一次，普通次数耗尽后仍能领到每日悬赏的遭遇，机会跨日保存',t=>{
 const {get,store,view,p,a,act,dungeon,enter,tick}=start(t);
 assert.throws(()=>act(enter()),{code:'EXPEDITION_TICKET'});
 for(let i=0;i<6;i++){
  assert.equal(dungeon().outcome,'won');
  if(i===2)assert.ok(view().nian>=1);
 }
 const before=view();assert.ok(before.nian>=2&&before.nian<=6);
 assert.equal(dungeon().nianFound,undefined);assert.equal(view().nian,before.nian);
 p.visit('meditationRoom');
 const v=store.getBounty(a,p.context).bounty,row=v.rows[0];
 store.bountyAction(a,{action:'accept',id:row.id,ticket:v.ticket,requestId:randomUUID()},p.context);
 p.visit(row.scene);
 const receipt=dungeon(row.id);assert.ok(receipt.nianFound&&receipt.bounty);
 assert.equal(view().nian,before.nian+1);
 assert.equal(dungeon(row.id).nianFound,undefined);assert.equal(view().nian,before.nian+1);
 assert.equal(store.getPublicKunta(a).nian,undefined);
 tick(86400000);
 assert.equal(get().nian.tickets,before.nian+1);assert.equal(view().today,0);
});
test('年兽开局验场、验版本和机会，断线或放弃没有奖励，重放不多扣，不能混入普通副本',t=>{
 const {get,p,view,act,enter,dungeon}=start(t);
 for(let i=0;i<3;i++)dungeon();
 const before=view(),req=enter();
 assert.throws(()=>act({...req,scene:'coffee2'}),{code:'EXPEDITION_SCENE'});
 assert.throws(()=>act({...req,server:2}),{code:'EXPEDITION_SCENE'});
 assert.throws(()=>act(req,{}),{code:'EXPEDITION_PRESENCE'});
 assert.throws(()=>act({...req,tickets:9}));assert.throws(()=>act({...req,expectedRevision:0}));
 assert.throws(()=>act({action:'startExpedition',areaId:0,gate:0,depth:0,expectedRevision:get().revision}));
 const energy=get().dojo.energy;
 const b=act(req).kunta.expedition;assert.equal(b.target.key,'event:nian');assert.equal(b.rules.energy,0);
 assert.equal(act(req).replayed,true);assert.equal(view().nian,before.nian-1);assert.equal(get().dojo.energy,energy);
 assert.throws(()=>act(enter()),{code:'KUNTA_BUSY'});
 assert.throws(()=>act({action:'expeditionTurn',move:'attack',turn:0,expeditionId:b.id},{}),{code:'EXPEDITION_PRESENCE'});
 const r=act({action:'leaveExpedition',expeditionId:b.id}).kunta.expedition.receipt;
 assert.equal(r.outcome,'abandoned');assert.equal(view().total,before.total);
 assert.equal(view().nian,before.nian-1);
 p.visit('1');assert.throws(()=>act(enter()),{code:'EXPEDITION_SCENE'});
});
test('年兽胜场单独加运气，不耗计分场次、不点亮副本，三胜必得一副可装备的面具',t=>{
 const {store,a,get,view,act,enter,fight,dungeon,tick,p}=start(t);
 for(let day=0;day<2;day++){
  if(day)tick(86400000);
  for(let i=0;i<6;i++)dungeon();
 }
 p.visit('meditationRoom');
 const before=view(),exp=get().explored;
 assert.ok(before.nian>=4);
 for(let i=0;i<4;i++){
  const {last,receipt:r}=fight(act(enter()).kunta.expedition);
  assert.equal(r.outcome,'won');assert.equal(r.nianPoints,3);assert.equal(r.xpAdded,0);assert.equal(r.first,false);
  assert.equal(r.fortune,undefined);assert.equal(r.itemId,null);assert.equal(r.nianFound,undefined);
  assert.equal(act(last).replayed,true);
  assert.equal(view().total,before.total+3*(i+1));assert.equal(view().today,6);
  assert.equal(view().nian,before.nian-1-i);assert.deepEqual(get().explored,exp);
  if(i===3)assert.equal(r.maskResult,'complete');
 }
 const masks=get().bag.filter(m=>m.itemId==='mask:nian');
 assert.equal(masks.length,1);
 const k=get();
 const after=act({action:'equip',slot:'mask',instanceId:masks[0].instanceId,expectedRevision:k.revision}).kunta;
 assert.equal(after.stamina,k.stamina+6);assert.equal(after.strength,k.strength+1);
 const projection=store.getPublicKunta(a);
 assert.equal(projection.loadout.mask.name,'年兽面具');assert.equal(projection.loadout.mask.instanceId,undefined);
});
