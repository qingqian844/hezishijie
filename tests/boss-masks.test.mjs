import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {bossMasks,expeditionCatalog} from '../server/expedition-catalog.mjs';
import {KUNTA_ITEM_BY_ID} from '../server/kunta-catalog.mjs';

function expedition(t){
 const x=sceneActivity(t),{store,tick}=x,p=x.player('百变探险家','midao'),a=p.account;
 const get=()=>store.getKunta(a).kunta;
 const act=(body,ctx=p.context)=>store.kuntaAction(a,{requestId:randomUUID(),...body},ctx);
 const start=(areaId=1,depth=1,ctx)=>act({action:'startExpedition',areaId,depth,gate:1,expectedRevision:get().revision},ctx).kunta.expedition;
 const turn=b=>({action:'expeditionTurn',move:b.turn===4?'focus':'attack',expeditionId:b.id,turn:b.turn,requestId:randomUUID()});
 const play=(b,ctx)=>{
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<60);tick(501);last=turn(b);
   b=act(last,ctx).kunta.expedition;
  }
  return {last,receipt:b.receipt};
 };
 store.yinweiMissionAction(a,{action:'guard',missionId:1});act({action:'enroll',expectedRevision:0});p.visit('boxSchool');
 return {...x,p,a,get,act,start,turn,play};
}
test('84 款首领面具按关卡映射，原图鉴 ID 保持不变，原画和分档图标可复现',()=>{
 const area=expeditionCatalog().areas;
 assert.equal(bossMasks.length,84);
 const all=area.filter(a=>!a.field).flatMap(a=>a.stages);
 assert.equal(new Set(all.map(s=>s.bossMask)).size,84);
 assert.ok(area.filter(a=>a.field).every(row=>!row.stages[0].bossMask));
 for(const stage of all){
  const v=KUNTA_ITEM_BY_ID.get(stage.bossMask);
  assert.ok(v&&v.type==='mask');assert.equal(v.name,stage.name+'面具 · '+stage.grade);
  assert.ok(Object.isFrozen(v)&&Object.isFrozen(v.bonuses));assert.equal(v.originalItemId,null);
  assert.equal(v.artKey,'mask-boss-'+stage.id+'-'+stage.depth);
 }
 assert.match(execFileSync(process.execPath,['scripts/draw-boss-masks.mjs','--check'],{encoding:'utf8'}),/84 expedition masks verified/);
});

test('中途退出、开战时不在房间、最后一击断线不能取面具，不影响此前普通通关档案',t=>{
 const {get,act,start,turn,play,tick,store,a}=expedition(t);
 const old=play(start(1,1,{}),{}).receipt;assert.ok(old.first);assert.equal(old.bossPrize,undefined);
 const before=get();
 const abandoned=start();act({action:'leaveExpedition',expeditionId:abandoned.id});
 assert.deepEqual(get().explored,before.explored);
 let b=start();assert.equal(b.bossTrial,true);
 while(b.enemyHp>b.combat.attackDamage){tick(501);b=act(turn(b)).kunta.expedition;}
 tick(501);const body=turn(b);assert.throws(()=>act(body,{}),{code:'EXPEDITION_PRESENCE'});
 const saved=get();assert.equal(saved.expedition.turn,b.turn);
 assert.deepEqual(saved.explored,before.explored);assert.equal(saved.bag.length,before.bag.length);
 const r=act(body).kunta.expedition.receipt;
 assert.ok(!r.first&&r.bossPrize);assert.equal(r.xpAdded,0);
 assert.equal(get().totalXp,before.totalXp);
 assert.equal(store.getPublicKunta(a).bag,undefined);
});

test('在线首领连胜最多三次获得指定面具，重复请求或已拥有不重发，可戴且不改盒帽',t=>{
 const {a,p,act,play,start,get,store}=expedition(t),outfit=p.profile().outfit,items=get().bag.length;
 const ids=[];
 for(let i=1;i<=3;i++){
  let got=false;
  for(let n=1;n<=3;n++){
   const {receipt:r,last}=play(start(1,i)),prize=r.bossPrize;
   assert.equal(r.first,n===1);
   const baseline=get();assert.equal(act(last).replayed,true);assert.deepEqual(get(),baseline);
   if(prize.maskResult==='won'){
    assert.equal(prize.mask.itemId,'mask:boss-1-'+i);ids.push(prize.mask.itemId);got=true;break;
   }
   assert.equal(prize.maskResult,'miss');assert.equal(get().explored[r.key].misses,n);
  }
  assert.equal(got,true);
  assert.equal(play(start(1,i)).receipt.bossPrize.maskResult,'complete');
 }
 assert.equal(get().bag.length,items+3);assert.deepEqual(p.profile().outfit,outfit);
 for(const id of ids){
  const before=get(),v=before.bag.find(r=>r.itemId===id);
  const after=act({action:'equip',instanceId:v.instanceId,slot:'mask',expectedRevision:before.revision}).kunta;
  assert.equal(after.loadout.mask.itemId,id);assert.equal(after.bag.filter(i=>i.equippedSlot==='mask').length,1);
  assert.equal(store.getPublicKunta(a).loadout.mask.instanceId,undefined);
 }
 assert.deepEqual(p.profile().outfit,outfit);
});
