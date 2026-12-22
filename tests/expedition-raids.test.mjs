import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {expeditionStages} from '../server/expedition-catalog.mjs';
import {createStore} from '../server/store.mjs';

function setup(t,id=3){
 const g=sceneActivity(t),{store,db,tick,now}=g,p=g.player('云上守卫','midao'),a=p.account;
 const spec=store.kuntaCatalog().expeditions.raids.find(r=>r.id===id),scene=spec.scene;
 const read=()=>store.getKunta(a).kunta;
 const send=(body,ctx=p.context)=>store.kuntaAction(a,body,ctx);
 const request=(action,values={})=>({action,requestId:randomUUID(),...values});
 store.yinweiMissionAction(a,{action:'guard',missionId:1});
 send(request('enroll',{expectedRevision:0}));p.visit(scene);
 function seed(orders=spec.orders,energy=100,xp=0){
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?,'$.dojo',json(?),'$.totalXp',?) WHERE account=?")
   .run(orders,JSON.stringify({energy,energyAt:now()}),xp,a);
 }
 function turn(b,move='attack'){
  tick(401);
  return request('expeditionTurn',{expeditionId:b.id,turn:b.turn,move});
 }
 function finish(b,move='attack'){
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<60);
   last=turn(b,move);b=send(last).kunta.expedition;
  }
  return {b,last};
 }
 function mushroom(n=6){
  for(let depth=1;depth<=n;depth++){
   const b=send(request('startExpedition',{areaId:2,gate:1,depth,expectedRevision:read().revision})).kunta.expedition;
   assert.equal(finish(b).b.status,'won');
  }
 }
 const progress=()=>read().raids?.[id];
 const action=(name,extra)=>request(name,{scene,areaId:id,server:1,expectedRevision:read().revision,confirmed:true,...extra});
 const start=(extra={})=>{
  const r=progress();
  return action('startRaid',{gate:1,depth:(r?.wins.length??0)+1,orders:r?0:spec.orders,energy:r?0:spec.energy,...extra});
 };
 const chest=()=>action('openRaidChest');
 const begin=(extra)=>send(start(extra)).kunta.expedition;
 const stock=()=>read().relicStock[spec.reward.itemId];
 const count=kind=>db.prepare('SELECT COUNT(*) n FROM kunta_events WHERE account=? AND source_kind=?').get(a,kind).n;
 return {...g,p,a,spec,read,seed,send,request,turn,finish,mushroom,progress,start,chest,begin,stock,count};
}

test('毒蝎巢穴 · 必须先击败蘑菇沼泽六关，原收藏、图鉴和密令均不因失败请求而变化',t=>{
 for(const n of [0,1,5]){
  const {mushroom,seed,begin,read,progress,chest,send}=setup(t);
  seed();mushroom(n);const before=read();
  assert.throws(()=>begin(),{code:'EXPEDITION_RAID_LOCKED'});
  assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
  assert.deepEqual(read(),before);assert.equal(progress(),undefined);
 }
});

test('毒蝎巢穴 · 严查在场、费用、入口、阶段、资格和确认，入场扣费、作战状态与流水一起回滚',async t=>{
 const g=setup(t),{read,mushroom,seed,start,p,a,actors,store,send,db,progress,count}=g;
 mushroom();const call=await activityApi(t,g);
 const post=body=>call(p,'kunta/action',body);
 seed(49,50);const order=start();
 assert.equal((await post(order)).code,'EXPEDITION_RAID_ORDERS');
 seed(50,49);assert.equal((await post(order)).code,'KUNTA_ENERGY');
 assert.equal(read().secretOrders,50);assert.equal(progress(),undefined);
 seed(50,50);const before=read();
 for(const extra of [{confirmed:false},{orders:1},{energy:-1},{areaId:2},{depth:6},{gate:0},{server:0},
  {scene:'gravelDesert'},{xp:999},{enemyHp:0},{expectedRevision:null},{reward:'五色叶'},{confirmed:undefined}]){
  assert.equal((await post({...order,...extra})).status,400,JSON.stringify(extra));
 }
 for(const extra of [{orders:0},{energy:0},{server:2},{depth:2},{expectedRevision:0}]){
  assert.equal((await post({...order,...extra})).status,409);
 }
 assert.throws(()=>store.kuntaAction(a,order),{code:'EXPEDITION_PRESENCE'});
 const actor=actors.get(a);
 for(const patch of [{scene:'4'},{server:2},{teamId:4},{owner:'visit'},{sessionId:'other'}]){
  actors.set(a,{...actor,...patch});assert.throws(()=>send(order),{code:'EXPEDITION_PRESENCE'});
 }
 actors.set(a,actor);
 db.exec("CREATE TRIGGER halt_raid BEFORE INSERT ON kunta_events WHEN NEW.source_kind='raidStart' BEGIN SELECT RAISE(ABORT,'stop entry'); END");
 assert.throws(()=>send(order),/stop entry/);assert.deepEqual(read(),before);
 db.exec('DROP TRIGGER halt_raid');
 const responses=await Promise.all([post(order),post(order),post({...order,requestId:randomUUID()})]);
 assert.equal(responses.filter(r=>r.status===200&&!r.replayed).length,1);
 assert.equal(read().secretOrders,0);assert.equal(read().dojo.energy,0);assert.equal(count('raidStart'),1);
 assert.equal(read().expedition.target.name,'白蝎子');assert.equal(progress().wins.length,0);
 assert.throws(()=>send(start()),{code:'KUNTA_BUSY'});
 assert.equal('raids' in store.getPublicKunta(a),false);
});

test('毒蝎巢穴 · 刷新、离开和超时保留入场资格，从原对手继续，不再收取密令或精力',t=>{
 const {seed,mushroom,progress,begin,turn,request,finish,p,send,read,actors,a,tick,start,now}=setup(t);
 mushroom();seed(50,50);
 const key=start();let b=send(key).kunta.expedition;
 assert.deepEqual(b.entry,{orders:50,energy:50});
 const first=progress().enteredAt;
 b=send(turn(b)).kunta.expedition;
 const actor=actors.get(a);actors.delete(a);
 assert.throws(()=>send(turn(b)),{code:'EXPEDITION_PRESENCE'});
 actors.set(a,actor);
 const again=send(key);assert.equal(again.replayed,true);assert.equal(again.kunta.expedition.turn,1);
 const left=send(request('leaveExpedition',{expeditionId:b.id})).kunta.expedition;
 assert.equal(left.status,'abandoned');
 assert.throws(()=>begin({energy:50,orders:50}),{code:'EXPEDITION_RAID_PRICE'});
 b=begin();assert.deepEqual(b.entry,{energy:0,orders:0});
 p.visit('4');assert.equal(read().expedition.status,'scope-left');
 assert.throws(()=>send(key),{code:'EXPEDITION_PRESENCE'});p.visit('illusionSwamp');
 b=begin();tick(b.expiresAt-now());assert.equal(read().expedition.status,'expired');
 assert.equal(progress().wins.length,0);assert.equal(progress().enteredAt,first);
 const energy=read().dojo.energy;
 assert.equal(finish(begin()).b.receipt.raid.depth,1);
 assert.equal(progress().wins.length,1);
 assert.equal(begin().target.name,'巨蝎守卫');assert.equal(read().secretOrders,0);
 assert.equal(read().dojo.energy,energy);
});

test('五位守卫 · 不借用六关奖励，末回合断线保留进度，通关宝箱仅发一次且材料能合成',async t=>{
 const g=setup(t),{a,seed,mushroom,db,begin,read,finish,progress,send,stock,chest,p,turn,start,count,spec,request}=g;
 seed(50,100,2500);mushroom();
 const original=read(),profile=p.profile(),before=stock();
 assert.equal(Object.keys(original.explored).length,6);assert.equal(before,0);
 assert.deepEqual(spec.stages.map(t=>t.name),['白蝎子','巨蝎守卫','红蝎子','黑尾蝎子','彩虹毒蝎']);
 assert.deepEqual(expeditionStages(3).map(s=>s.name),Array(6).fill('紫尾蝎'));
 let total=0;
 for(const [i,t] of spec.stages.entries()){
  assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
  let b=begin();
  assert.equal(b.target.key,t.key);assert.equal(b.target.art,t.art);assert.equal(b.rules.energy,i?0:50);
  if(i===0){
   while(b.enemyHp>Math.max(1,b.combat.attackDamage-t.combat.guard))b=send(turn(b)).kunta.expedition;
   const saved=read(),final=turn(b);
   db.exec("CREATE TRIGGER stop_final BEFORE INSERT ON kunta_events WHEN NEW.source_kind='expedition' BEGIN SELECT RAISE(ABORT,'stop final');END");
   assert.throws(()=>send(final),/stop final/);assert.deepEqual(read(),saved);
   db.exec('DROP TRIGGER stop_final');
  }
  const {b:done,last}=finish(b),r=done.receipt;
  assert.equal(done.status,'won');assert.equal(r.raid.depth,i+1);assert.equal(r.raid.complete,i===4);
  assert.equal(r.xpAdded,t.xp);total+=t.xp;
  for(const key of ['fortune','material','bossPrize','bounty','nianFound'])assert.equal(r[key],undefined);
  const retry=send(last);assert.equal(retry.replayed,true);
  assert.equal(progress().wins.length,i+1);assert.equal(progress().wins[i].receiptId,r.id);
  assert.equal(stock(),before);assert.deepEqual(read().explored,original.explored);
 }
 assert.equal(read().totalXp,original.totalXp+total);assert.equal(read().dojo.energy,20);assert.equal(read().secretOrders,0);
 assert.throws(()=>send(start({depth:5})),{code:'EXPEDITION_RAID_COMPLETE'});
 const claim=chest(),call=await activityApi(t,g),post=body=>call(p,'kunta/action',body);
 assert.equal((await post({...claim,quantity:400})).status,400);
 db.exec("CREATE TRIGGER stop_chest BEFORE INSERT ON kunta_actions WHEN NEW.account IS NOT NULL BEGIN SELECT RAISE(ABORT,'no chest'); END");
 assert.throws(()=>send(claim),/no chest/);assert.equal(count('raidChest'),0);
 assert.equal(stock(),0);assert.equal(progress().chest,null);
 db.exec('DROP TRIGGER stop_chest');
 const result=await Promise.all([post(claim),post(claim)]);
 assert.equal(result.filter(x=>x.replayed).length,1);assert.deepEqual(result[0].chest,result[1].chest);
 assert.equal(count('raidChest'),1);assert.equal(stock(),3);
 assert.equal(progress().chest.name,'五色叶');assert.equal(read().relicStock['64000004'],18);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
 assert.deepEqual(p.profile(),profile);
 p.visit('boxSchool');
 const fight=send(request('startExpedition',{areaId:1,depth:1,gate:1,expectedRevision:read().revision})).kunta.expedition;
 assert.equal(finish(fight).b.receipt.material.name,'糖果纸');
 send(request('craftRelic',{itemId:'relic:61020031',expectedRevision:read().revision,scene:'boxSchool',server:1}));
 assert.equal(stock(),2);assert.equal(read().relicStock['64000003'],1);
 assert.ok(read().bag.some(r=>r.name==='幽灵糖果'));p.visit('illusionSwamp');
 const reopened=createStore({filename:g.filename,now:g.now,getLiveActor:(id)=>g.actors.get(id)});
 try{
  assert.equal(reopened.getKunta(a).kunta.relicStock['64000006'],2);
  assert.equal(reopened.kuntaAction(a,claim,p.context).replayed,true);assert.equal(reopened.getKunta(a).kunta.relicStock['64000006'],2);
 }finally{reopened.close();}
});

test('毒蝎巢穴 · 挑战失利后从当前对手开始，未用掉的经验卡保留，胜利才扣',t=>{
 const {seed,mushroom,progress,begin,send,read,db,a,finish,turn}=setup(t);
 mushroom();seed(50,50);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.activeCard','60000001','$.cardStock',json(?)) WHERE account=?")
  .run(JSON.stringify({'60000001':1}),a);
 let b=begin({gate:4});
 // Spend focus at full health. The last enemy can win the extra turn.
 b=send(turn(b,'focus')).kunta.expedition;
 const first=finish(b).b;
 assert.equal(first.receipt.xpAdded,30);assert.equal(first.receipt.cardUsed.left,0);
 for(let i=1;i<4;i++)assert.equal(finish(begin()).b.status,'won');
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.activeCard','60000001','$.cardStock',json(?)) WHERE account=?")
  .run(JSON.stringify({'60000001':1}),a);
 const xp=read().totalXp;
 const final=begin({gate:4});
 const weak=send(turn(final,'focus')).kunta.expedition;
 const loss=finish(weak).b;
 assert.equal(loss.status,'lost');assert.equal(loss.receipt.xpAdded,0);assert.equal(progress().wins.length,4);
 assert.equal(read().totalXp,xp);assert.equal(read().supplies.active.left,1);
 const again=begin({gate:1});
 assert.deepEqual(again.entry,{orders:0,energy:0});
 assert.equal(again.target.key,loss.target.key);assert.equal(read().secretOrders,0);
 assert.equal(finish(again).b.receipt.xpAdded,70);assert.equal(read().supplies.active,null);
 assert.equal(progress().wins.length,5);
});

test('突袭火焰山 · 热刺迷城无蘑菇前置，首战需 50 密令和 30 精力，撤离、重试和开箱都不再扣',t=>{
 const {spec,seed,begin,read,start,chest,send,finish,stock,request,progress,count}=setup(t,4);
 assert.equal(spec.scene,'gravelDesert');assert.equal(spec.requires,null);
 assert.deepEqual(spec.stages.map(m=>m.name),['仙人球','秃仙人掌','倒刺仙人掌','钢盔仙人掌','机甲仙人掌']);
 assert.deepEqual(expeditionStages(4).map(m=>m.name),Array(6).fill('仙人守卫'));
 seed(50,29,1800);
 const order=start();assert.equal(order.energy,30);assert.equal(order.orders,50);
 assert.throws(()=>send(order),{code:'KUNTA_ENERGY'});
 assert.throws(()=>begin({energy:50}),{code:'EXPEDITION_RAID_TERMS'});
 seed(49,30,1800);assert.throws(()=>send(order),{code:'EXPEDITION_RAID_ORDERS'});
 seed(50,30,1800);const before=read();
 const first=send(order).kunta.expedition;
 assert.equal(first.rules.energy,30);assert.equal(read().secretOrders,0);assert.equal(read().dojo.energy,0);
 assert.equal(send(order).replayed,true);
 send(request('leaveExpedition',{expeditionId:first.id}));
 for(const [i,target] of spec.stages.entries()){
  const battle=begin();
  assert.deepEqual(battle.entry,{orders:0,energy:0});
  assert.equal(battle.target.name,target.name);assert.equal(battle.target.key,'raid:4:'+(i+1));
  const win=finish(battle).b;
  assert.equal(win.status,'won');assert.equal(win.receipt.raid.depth,i+1);
  assert.equal(stock(),0);assert.equal(read().secretOrders,0);assert.equal(read().dojo.energy,0);
 }
 const cmd=chest(),out=send(cmd);
 assert.deepEqual(out.chest,{areaId:4,itemId:'64000007',quantity:3,name:'钻石砂',claimedAt:progress().chest.claimedAt});
 assert.equal(send(cmd).replayed,true);assert.equal(stock(),3);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
 assert.equal(count('raidChest'),1);assert.equal(read().totalXp,before.totalXp+125);
 assert.deepEqual(read().explored,before.explored);
});

test('九月探险 · 同一隐卫能保留两条付费路线，不能跨图冒领或拿巢穴的入场记录抵扣迷城',t=>{
 const {seed,mushroom,read,begin,finish,p,request,send}=setup(t);
 mushroom();seed(100,80,2500);finish(begin());
 const scorpion=read().raids[3];
 assert.equal(scorpion.wins.length,1);
 const start=(extra={})=>request('startRaid',{gate:1,areaId:4,depth:1,scene:'gravelDesert',server:1,
  energy:30,orders:50,expectedRevision:read().revision,confirmed:true,...extra});
 assert.throws(()=>send(start()),{code:'EXPEDITION_PRESENCE'});
 p.visit('gravelDesert');
 assert.throws(()=>send(start({orders:0,energy:0})),{code:'EXPEDITION_RAID_PRICE'});
 assert.throws(()=>send(start({depth:2})),{code:'EXPEDITION_RAID_DEPTH'});
 const b=send(start()).kunta.expedition;
 finish(b);assert.equal(read().secretOrders,0);assert.equal(read().dojo.energy,0);
 const desert=read().raids[4];assert.equal(desert.wins[0].key,'raid:4:1');
 assert.deepEqual(read().raids[3],scorpion);
 p.visit('illusionSwamp');assert.equal(begin().target.name,'巨蝎守卫');
 assert.deepEqual(read().raids[4],desert);
});
