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

function diving(t){
 const g=setup(t,6),{start,spec,request,p,store,a,send}=g;
 const rent=()=>{
  p.visit('matou');store.rentQuayGear(a,{item:'shark',days:1,requestId:randomUUID()},p.context);
  p.visit('deepSea');
 };
 const dive=(extra={})=>start({airMs:spec.oxygen.initialMs,...extra});
 const begin=()=>send(dive()).kunta.expedition;
 const air=(b,window=1,extra={})=>request('takeOxygen',{expeditionId:b.id,window,scene:spec.scene,server:1,...extra});
 return {...g,rent,dive,begin,air};
}

test('诺亚遗迹 · 鲨鱼帽、免费氧气、切换站台与其他路线严格分开，不给普通战斗额外加时',t=>{
 const {rent,dive,read,progress,send,begin,spec,p,tick,air}=diving(t);
 assert.deepEqual(spec.stages.map(t=>t.name),['蟹将','深海虾兵']);
 assert.throws(()=>send(dive()),{code:'EXPEDITION_GEAR'});
 assert.equal(progress(),undefined);
 rent();const before=read();
 for(const extra of [{airMs:0},{airMs:36001},{airMs:undefined},{airMs:'36000'},{orders:50},{energy:30}]){
  assert.throws(()=>send(dive(extra)),{status:400});
 }
 assert.deepEqual(read(),before);
 const b=begin();assert.equal(b.expiresAt-b.startedAt,36000);
 assert.deepEqual(b.entry,{orders:0,energy:0});assert.equal(b.target.name,'蟹将');
 const snapshot=read();
 assert.equal(snapshot.dojo.energy,before.dojo.energy);assert.equal(snapshot.secretOrders,before.secretOrders);
 tick(5000);
 assert.throws(()=>send(air(b,1,{server:2})),{code:'EXPEDITION_PRESENCE'});
 assert.throws(()=>send(air(b,1,{scene:'illusionSwamp'})),{code:'EXPEDITION_AIR_REQUEST'});
 assert.throws(()=>send(air(b,1,{expeditionId:randomUUID()})),{code:'EXPEDITION_NOT_FOUND'});
 assert.throws(()=>send(air(b),{}),{code:'EXPEDITION_PRESENCE'});
 p.visit('deepSea',2);assert.equal(read().expedition.status,'scope-left');
 assert.throws(()=>send(air(b)),{code:'EXPEDITION_PRESENCE'});assert.equal(progress().wins.length,0);
 p.visit('deepSea');tick(86400000);assert.throws(()=>begin(),{code:'EXPEDITION_GEAR'});
 const other=setup(t,4);other.seed();
 assert.throws(()=>other.begin({airMs:36000}),{code:'EXPEDITION_RAID_AIR'});
 const normal=diving(t);normal.rent();
 const regular=normal.send(normal.request('startExpedition',{areaId:6,gate:1,depth:1,expectedRevision:normal.read().revision})).kunta.expedition;
 assert.equal(regular.oxygen,undefined);normal.tick(5100);
 assert.throws(()=>normal.send(normal.air(regular)),{code:'EXPEDITION_NO_AIR'});
});

test('海蚌 · 七秒开放窗口由战斗时钟决定，同窗并发、旧单重试、关闭边界和写入回滚',async t=>{
 const g=diving(t),{rent,begin,air,read,send,tick,count,now,p,db,turn}=g;
 rent();const call=await activityApi(t,g),post=body=>call(p,'kunta/action',body);
 const b=begin(),first=air(b);
 for(const changes of [{window:0},{window:1.5},{window:'1'},{expiresAt:b.expiresAt+1000},{airMs:999999},{turn:0},{oxygen:{count:1}}])
  assert.equal((await post({...first,...changes})).status,400);
 assert.throws(()=>send(first),{code:'EXPEDITION_CLAM_CLOSED'});
 tick(4999);assert.throws(()=>send(first),{code:'EXPEDITION_CLAM_CLOSED'});
 tick(1);const before=read();
 db.exec("CREATE TRIGGER stop_air BEFORE INSERT ON kunta_events WHEN NEW.source_kind='raidAir' BEGIN SELECT RAISE(ABORT,'air test');END");
 assert.throws(()=>send(first),/air test/);assert.deepEqual(read(),before);
 db.exec('DROP TRIGGER stop_air');
 const results=await Promise.all([post(first),post(first),post(air(b))]);
 const ok=results.filter(r=>r.status===200&&!r.replayed);
 assert.equal(ok.length,1);assert.equal(count('raidAir'),1);
 const state=read();
 assert.equal(state.expedition.turn,0);assert.equal(state.expedition.enemyHp,b.enemyHp);
 assert.equal(state.expedition.expiresAt,b.expiresAt+12000);assert.equal(state.expedition.oxygen.count,1);
 assert.equal(state.revision,before.revision+1);
 assert.throws(()=>send(air(b)),{code:'EXPEDITION_AIR_TAKEN'});
 tick(7000);assert.equal(now()-b.startedAt,12000);
 assert.throws(()=>send(air(b)),{code:'EXPEDITION_CLAM_CLOSED'});
 assert.throws(()=>send(air(b,2)),{code:'EXPEDITION_CLAM_CLOSED'});
 const played=send(turn(b)).kunta.expedition;assert.equal(played.turn,1);
 tick(23999-(now()-b.startedAt));
 const second=air(b,2);
 const result=send(second);
 assert.deepEqual(result.air,{expeditionId:b.id,window:2,count:2,bonusMs:12000,expiresAt:b.expiresAt+24000});
 tick(1);assert.throws(()=>send(air(b,2)),{code:'EXPEDITION_CLAM_CLOSED'});
 tick(5000);send(air(b,3));tick(12000);
 assert.throws(()=>send(air(b,4)),{code:'EXPEDITION_AIR_TAKEN'});
 assert.equal(count('raidAir'),3);const after=read();assert.equal(after.expedition.expiresAt,b.startedAt+72000);
 const retry=send(second);assert.equal(retry.replayed,true);assert.deepEqual(retry.air,result.air);assert.deepEqual(retry.kunta,after);
});

test('诺亚遗迹 · 离线耗尽氧气即撤退，只重打当前关，宝箱只结算一次，面具和玻璃珠在同一事务入账',t=>{
 const g=diving(t),{rent,begin,air,read,send,tick,now,finish,turn,progress,count,spec,chest,stock,db}=g;
 rent();const before=read(),first=begin();
 assert.equal(finish(first).b.status,'won');const original=read(),b=begin();assert.equal(b.target.name,'深海虾兵');
 tick(5010);const packet=air(b);
 send(packet);const played=send(turn(b)).kunta.expedition;
 const last=turn(played);tick(played.expiresAt-now()-1);
 assert.equal(read().expedition.status,'active');
 tick(1);
 assert.throws(()=>send(last),{code:'EXPEDITION_OVER'});
 const failed=read();assert.equal(failed.expedition.status,'expired');assert.equal(failed.expedition.receipt.reason,'oxygen');
 assert.equal(failed.expedition.receipt.xpAdded,0);assert.equal(failed.totalXp,original.totalXp);
 assert.equal(send(packet).kunta.expedition.status,'expired');
 assert.equal(count('expedition'),2);assert.equal(progress().wins.length,1);assert.equal(stock(),0);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
 const next=begin();assert.equal(next.target.name,'深海虾兵');assert.equal(next.oxygen.count,0);assert.equal(next.expiresAt-next.startedAt,36000);
 assert.equal(finish(next).b.status,'won');const cmd=chest(),prior=read();
 assert.equal(prior.totalXp,before.totalXp+35);
 db.exec("CREATE TRIGGER stop_treasure BEFORE INSERT ON kunta_events WHEN NEW.source_kind='raidChest' BEGIN SELECT RAISE(ABORT,'seal');END");
 assert.throws(()=>send(cmd),/seal/);assert.deepEqual(read(),prior);db.exec('DROP TRIGGER stop_treasure');
 const out=send(cmd),paid=read(),r=out.chest;
 assert.ok(['won','miss'].includes(r.maskResult));
 assert.equal(paid.bag.filter(i=>i.itemId===spec.mask).length,r.maskResult==='won'?1:0);
 assert.equal(r.mask?.itemId,r.maskResult==='won'?spec.mask:undefined);
 assert.equal(stock(),3);assert.equal(r.name,'玻璃珠');assert.deepEqual(paid.explored,before.explored);
 assert.deepEqual(send(cmd).chest,r);assert.equal(send(cmd).replayed,true);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});assert.equal(count('raidChest'),1);
 assert.deepEqual(read(),paid);
});

test('诺亚遗迹 · 如果在六关收藏时已获得螃蟹将军面具，开箱不重复发放',t=>{
 const {rent,seed,read,send,request,finish,begin,spec,chest,stock}=diving(t);
 rent();seed(50,100,1700);
 for(let i=0;i<3&&!read().bag.some(m=>m.itemId===spec.mask);i++){
  const b=send(request('startExpedition',{areaId:6,gate:1,depth:1,expectedRevision:read().revision})).kunta.expedition;
  assert.equal(finish(b).b.status,'won');
 }
 const original=read();assert.equal(original.bag.filter(i=>i.itemId===spec.mask).length,1);
 finish(begin());finish(begin());
 assert.equal(send(chest()).chest.maskResult,'complete');assert.equal(stock(),6);
 assert.deepEqual(read().bag,original.bag);
});

function planet(t){
 const x=setup(t,9);
 const gear=()=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?),'$.outfit.hat','10007') WHERE account=?")
  .run(JSON.stringify([['10007','10007',0,'Infinity']]),x.a);
 const step=(b,move)=>x.send(x.turn(b,move)).kunta.expedition;
 return {...x,gear,step};
}

test('发条星球 · 十月芭蕾熊要戴太空头盔，第三回合跳踢可格挡，击退或撤离后不串入六关',t=>{
 const {spec,seed,read,gear,send,request,begin,progress,finish,step,turn,stock}=planet(t);
 assert.deepEqual(spec.boss,{stars:4,range:'70–75',maskName:'好奇号舰长面具'});
 assert.equal(spec.stages.length,1);
 assert.throws(()=>begin(),{code:'EXPEDITION_GEAR'});
 gear();seed(34,82,2800);
 assert.throws(()=>begin({orders:1}),{code:'EXPEDITION_RAID_TERMS'});
 assert.throws(()=>begin({airMs:36000}),{code:'EXPEDITION_RAID_AIR'});
 assert.throws(()=>begin({depth:2}),{code:'EXPEDITION_RAID_TERMS'});
 const before=read(),start=begin();
 assert.equal(start.target.name,'发条芭蕾熊');
 assert.deepEqual(start.entry,{orders:0,energy:0});
 const second=step(step(start,'attack'),'attack');
 assert.equal(second.counterSkill,undefined);assert.equal(start.playerHp-second.playerHp,24);
 const cmd=turn(second),third=send(cmd).kunta.expedition;
 assert.equal(second.playerHp-third.playerHp,26);
 assert.deepEqual(third.counterSkill,{guarded:false,turn:3,name:'凌空跳踢'});
 assert.match(third.log.at(-1),/凌空跳踢/);assert.equal(send(cmd).replayed,true);
 assert.equal(read().expedition.playerHp,third.playerHp);
 send(request('leaveExpedition',{expeditionId:start.id}));
 assert.equal(progress().wins.length,0);assert.equal(stock(),before.relicStock['64000008']);
 const again=begin({gate:3}),two=step(step(again,'attack'),'attack'),three=step(two,'defend');
 assert.deepEqual(three.counterSkill,{guarded:true,turn:3,name:'凌空跳踢'});
 assert.equal(three.playerHp,two.playerHp);assert.equal(two.enemyHp-three.enemyHp,4);
 assert.match(three.log.at(-1),/跳踢被格挡/);
 const {b,last}=finish(three);
 assert.equal(b.status,'won');assert.equal(send(last).replayed,true);
 assert.equal(progress().wins.length,1);assert.equal(b.receipt.xpAdded,45);
 assert.equal(read().secretOrders,34);assert.equal(read().dojo.energy,82);
 assert.deepEqual(read().explored,before.explored);
 const regular=send(request('startExpedition',{areaId:9,gate:1,depth:1,expectedRevision:read().revision})).kunta.expedition;
 assert.equal(regular.target.name,'好奇号舰长');assert.equal(regular.target.counterSkill,undefined);
 const end=finish(regular).b;assert.equal(end.counterSkill,undefined);assert.ok(end.receipt.first);
});

test('发条星球 · 宝箱与六关收集分开，失败回滚后同一请求只能发三块积木',t=>{
 const {spec,seed,gear,read,begin,send,finish,stock,chest,db,count,progress}=planet(t);
 gear();seed(0,100,3100);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
 const {b}=finish(begin());assert.equal(b.status,'won');
 const before=stock(),cmd=chest();
 db.exec("CREATE TRIGGER failed_box BEFORE INSERT ON kunta_events WHEN NEW.source_kind='raidChest' BEGIN SELECT RAISE(ABORT,'chest failed'); END");
 assert.throws(()=>send(cmd),/chest failed/);
 assert.equal(progress().chest,null);assert.equal(stock(),before);assert.equal(count('raidChest'),0);
 db.exec('DROP TRIGGER failed_box');
 const prize=send(cmd).chest;
 assert.equal(prize.name,'积木块');assert.equal(prize.quantity,3);
 assert.ok(['miss','won'].includes(prize.maskResult));
 assert.equal(read().bag.filter(i=>i.itemId===spec.mask).length,prize.maskResult==='won'?1:0);
 assert.deepEqual(send(cmd).chest,prize);assert.equal(stock(),before+3);
 assert.equal(count('raidChest'),1);assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
});

test('芭蕾熊 · 凝神、格挡后才出手，先手卡打断第三回合跳踢，重放不多用卡',t=>{
 const {seed,gear,db,a,begin,send,step,read,turn,finish}=planet(t);
 gear();seed(30,100,3200);
 db.prepare("UPDATE kunta_state SET data=json_set(data,'$.activeCard','60000019','$.cardStock',json(?)) WHERE account=?")
  .run(JSON.stringify({'60000019':1}),a);
 let b=step(step(begin(),'focus'),'defend');
 const cmd=turn(b),first=send(cmd).kunta.expedition;
 assert.equal(first.playerHp,b.playerHp);assert.equal(first.counterSkill.preempted,true);
 assert.match(first.log.at(-1),/打断凌空跳踢/);assert.equal(send(cmd).replayed,true);
 b=step(step(step(first,'attack'),'attack'),'attack');
 assert.equal(b.counterSkill.turn,6);assert.ok(!b.counterSkill.preempted);
 assert.equal(first.playerHp-b.playerHp,50);
 finish(b);assert.equal(read().supplies.active,null);
});

function temple(t){
 const g=setup(t,10);
 const rent=()=>{
  g.p.visit('matou');g.store.rentQuayGear(g.a,{item:'shark',days:1,requestId:randomUUID()},g.p.context);
  g.p.visit('deepSea');
 };
 return {...g,rent};
}

test('海底神殿 · 鲨鱼帽须在有效期，神殿不用氧气，不能挪用诺亚遗迹记录，过期后重租才能开箱',t=>{
 const {p,a,db,read,send,begin,rent,tick,seed,spec,start,request,chest,progress,finish,count,stock}=temple(t);
 assert.deepEqual(spec.boss,{stars:4,range:'55–60',maskName:'大嘴章鱼面具'});
 assert.equal(spec.oxygen,undefined);assert.equal(spec.mask,'mask:boss-10-1');
 assert.throws(()=>begin(),{code:'EXPEDITION_GEAR'});
 rent();seed(0,100,1300);
 assert.throws(()=>send(start({airMs:36000})),{code:'EXPEDITION_RAID_AIR'});
 assert.throws(()=>send(start({scene:'blackHole'})),{status:400});
 const before=read(),b=begin();
 assert.equal(b.target.name,'大嘴章鱼');assert.ok(!b.oxygen&&!b.target.counterSkill);tick(60000);
 assert.equal(read().expedition.status,'active');
 assert.throws(()=>send(request('takeOxygen',{expeditionId:b.id,scene:b.scene,server:1,window:1})),{code:'EXPEDITION_NO_AIR'});
 const {b:end,last}=finish(b);
 assert.equal(end.status,'won');assert.equal(end.receipt.xpAdded,40);
 assert.equal(send(last).replayed,true);
 assert.equal(read().dojo.energy,before.dojo.energy);assert.equal(read().secretOrders,0);
 assert.deepEqual(read().explored,before.explored);
 assert.equal(read().raids[6],undefined);
 assert.throws(()=>send({...chest(),areaId:6}),{code:'EXPEDITION_RAID_INCOMPLETE'});
 tick(86400000);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_GEAR'});
 assert.equal(progress().chest,null);assert.equal(stock(),0);
 rent();const opening=chest(),paid=send(opening);
 assert.equal(paid.chest.name,'蝴蝶贝');assert.equal(paid.chest.quantity,3);
 assert.equal(count('raidChest'),1);assert.equal(send(opening).replayed,true);
 assert.equal(stock(),3);assert.equal(read().relicStock['64000009'],before.relicStock['64000009']);
 assert.equal(read().bag.some(row=>row.itemId===spec.mask),paid.chest.maskResult==='won');
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
});

test('海底神殿 · 先从六关第一关获得大嘴章鱼面具，神殿保留同一件且不影响后续收藏',t=>{
 const {rent,seed,send,read,request,begin,finish,chest,stock,spec}=temple(t);
 rent();seed(0,100,2100);
 const regular=depth=>send(request('startExpedition',{areaId:10,gate:1,depth,expectedRevision:read().revision})).kunta.expedition;
 const masks=()=>read().bag.filter(i=>i.itemId===spec.mask);
 for(let i=0;i<3&&!masks().length;i++)finish(regular(1));
 const held=masks();assert.equal(held.length,1);
 assert.equal(stock(),3);finish(begin());
 const won=send(chest());assert.equal(won.chest.maskResult,'complete');
 assert.deepEqual(masks(),held);assert.equal(stock(),6);
 assert.equal(finish(regular(2)).b.receipt.itemId,62072068);
 assert.equal(stock(),9);assert.deepEqual(masks(),held);
});

test('远古地洞 · 只认森林守卫酋长，普通六关、部落勇士和未完成的酋长战都不解锁',t=>{
 const {spec,read,send,request,begin,finish,progress,seed,count}=setup(t,8);
 seed(50,100,1750);
 const start=id=>send(request('startExpedition',{areaId:id,gate:id===8?1:0,depth:id===8?1:0,expectedRevision:read().revision})).kunta.expedition;
 assert.deepEqual(spec.stages.map(t=>t.name),['草蜘蛛','毛足蜘蛛','绿毒蜘蛛','火纹蜘蛛']);
 assert.equal(spec.requires,1277);
 assert.throws(()=>begin(),{code:'EXPEDITION_RAID_LOCKED'});
 assert.equal(finish(start(8)).b.status,'won');finish(start(1276));
 const first=start(1277);send(request('leaveExpedition',{expeditionId:first.id}));
 const before=read();
 assert.throws(()=>begin(),/击败部落酋长/);
 assert.deepEqual(read(),before);assert.equal(progress(),undefined);assert.equal(count('raidStart'),0);
 finish(start(1277));
 assert.equal(begin().target.name,'草蜘蛛');
 assert.equal(count('raidStart'),1);assert.equal(read().secretOrders,50);
});

test('远古地洞 · 四战只记录有效胜利，撤退重连、下一战和宝箱都不改六关进度',t=>{
 const {seed,begin,finish,progress,read,send,request,p,count,chest,stock,turn}=setup(t,8);
 seed(17,91,1750);
 const guard=send(request('startExpedition',{areaId:1277,depth:0,gate:0,expectedRevision:read().revision})).kunta.expedition;
 finish(guard);const before=read();
 assert.throws(()=>begin({depth:3}),{code:'EXPEDITION_RAID_DEPTH'});
 assert.throws(()=>begin({orders:50}),{code:'EXPEDITION_RAID_TERMS'});
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
 const exp=[15,20,25,30];
 for(const [i,amount] of exp.entries()){
  let b=begin();
  assert.equal(b.target.depth,i+1);assert.deepEqual(b.entry,{orders:0,energy:0});
  if(i===1){
   send(request('leaveExpedition',{expeditionId:b.id}));
   assert.equal(progress().wins.length,1);
   b=begin();assert.equal(b.target.name,'毛足蜘蛛');
  }
  if(i===2){
   const cmd=turn(b);b=send(cmd).kunta.expedition;
   assert.equal(read().expedition.turn,1);assert.equal(send(cmd).replayed,true);
  }
  const {b:end,last}=finish(b);
  assert.equal(end.receipt.xpAdded,amount);assert.equal(send(last).replayed,true);
  assert.equal(progress().wins.length,i+1);
  if(i<3)assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
 }
 assert.equal(read().dojo.energy,before.dojo.energy);assert.equal(read().secretOrders,17);
 assert.deepEqual(read().explored,before.explored);
 assert.equal(read().totalXp-before.totalXp,90);
 const open=chest();
 p.visit('boxSchool');assert.throws(()=>send(open));assert.equal(stock(),0);
 p.visit('jurassicForest');
 const prize=send(open).chest;assert.equal(prize.name,'怪青木');assert.equal(stock(),3);
 assert.equal(read().bag.some(m=>m.itemId==='mask:boss-8-1'),prize.maskResult==='won');
 assert.deepEqual(send(open).chest,prize);assert.equal(count('raidChest'),1);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
 assert.equal(stock(),3);assert.equal(read().relicStock['64000006'],0);
});

function playground(g,ids=g.spec.campus.guards){
 for(const areaId of ids){
  const guard=g.send(g.request('startExpedition',{areaId,depth:0,gate:0,expectedRevision:g.read().revision})).kunta.expedition;
  assert.equal(g.finish(guard).b.status,'won');
 }
}

test('校园探险 · 四名操场守卫可乱序，重复、撤退和六关胜利不能替代缺少的守卫',t=>{
 const g=setup(t,1),{spec,seed,read,request,send,begin,finish,count,progress}=g;
 assert.deepEqual(spec.campus.guards,[1073,1512,1513,1072]);
 seed(25,100,220);
 assert.throws(()=>begin(),/先击败教导主任/);
 playground(g,[1513,1072,1513,1073]);
 const ordinary=send(request('startExpedition',{areaId:1,depth:1,gate:1,expectedRevision:read().revision})).kunta.expedition;
 assert.equal(finish(ordinary).b.status,'won');
 const left=send(request('startExpedition',{areaId:1512,depth:0,gate:0,expectedRevision:read().revision})).kunta.expedition;
 send(request('leaveExpedition',{expeditionId:left.id}));
 const before=read();
 assert.throws(()=>begin(),/先击败外语老师/);assert.deepEqual(read(),before);
 assert.equal(progress(),undefined);assert.equal(count('raidStart'),0);
 playground(g,[1512]);
 assert.throws(()=>begin({orders:0}),{code:'EXPEDITION_RAID_PRICE'});
 assert.throws(()=>begin({energy:0}),{code:'EXPEDITION_RAID_PRICE'});
 seed(24,100,220);assert.throws(()=>begin(),{code:'EXPEDITION_RAID_ORDERS'});
 seed(25,14,220);assert.throws(()=>begin(),{code:'KUNTA_ENERGY'});
 assert.equal(read().secretOrders,25);assert.equal(progress(),undefined);
 seed(25,15,220);assert.deepEqual(begin().entry,{orders:25,energy:15});
 assert.equal(read().secretOrders,0);assert.equal(read().dojo.energy,0);
});

test('守卫教学楼 · 三战独立结算对应面具，首战撤退不重收门票，宝箱和重放不再抽',t=>{
 const g=setup(t,1),{seed,read,start,send,begin,request,finish,count,progress,stock,chest}=g;
 seed(50,100,220);playground(g);
 const old=read(),ticket=start(),entry=send(ticket).kunta.expedition;
 assert.equal(send(ticket).replayed,true);
 send(request('leaveExpedition',{expeditionId:entry.id}));
 assert.equal(progress().wins.length,0);assert.equal(read().secretOrders,25);
 assert.equal(read().dojo.energy,old.dojo.energy-15);
 assert.throws(()=>begin({orders:25,energy:15}),{code:'EXPEDITION_RAID_PRICE'});
 for(const [i,name] of ['脑电波怪','知了了','萤火虫'].entries()){
  assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
  const mask=['mask:pulse','mask:cicada','mask:boss-1-1'][i],b=begin();
  assert.equal(b.target.name,name);assert.equal(b.target.prizeMask,mask);
  assert.deepEqual(b.entry,{orders:0,energy:0});
  const {b:end,last}=finish(b),win=progress().wins[i];
  assert.equal(end.status,'won');assert.deepEqual(win.drop,end.receipt.drop);
  const paid=read();assert.ok(['won','miss'].includes(win.drop.maskResult));
  if(win.drop.maskResult==='won')assert.equal(win.drop.mask.itemId,mask);
  assert.equal(paid.bag.filter(m=>m.itemId===mask).length,win.drop.mask?1:0);
  assert.equal(send(last).replayed,true);assert.deepEqual(read(),paid);
 }
 assert.equal(stock(),0);assert.equal(read().totalXp,old.totalXp+60);
 const beforeChest=read(),open=chest();assert.equal(send(open).chest.name,'糖果纸');
 assert.equal(send(open).replayed,true);assert.equal(stock(),3);
 assert.throws(()=>begin({depth:3}),{code:'EXPEDITION_RAID_COMPLETE'});
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
 assert.equal(count('raidChest'),1);assert.equal(count('raidStart'),4);
 assert.deepEqual(read().bag,beforeChest.bag);assert.deepEqual(read().explored,old.explored);
 assert.equal(read().secretOrders,25);assert.equal(read().dojo.energy,65);
});

test('夺回实验楼 · 必须打败四个守卫，教学楼入场、进度和收据不抵扣实验楼费用',t=>{
 const g=setup(t,5),{spec,read,send,seed,begin,progress,finish,request,chest,stock,count}=g;
 assert.deepEqual(spec.stages.map(t=>t.name),['二氧化碳','硫化氢','笑气','小偷']);
 assert.equal(spec.campus.range,'25–30');assert.equal(spec.mask,'mask:boss-5-1');
 seed(50,100,220);playground(g,[1072,1513,1073]);
 assert.throws(()=>begin(),/先击败外语老师/);assert.equal(progress(),undefined);
 playground(g,[1512]);
 const enter=(action,more)=>request(action,{areaId:1,scene:'boxSchool',server:1,expectedRevision:read().revision,confirmed:true,...more});
 for(const depth of [1,2,3]){
  const b=send(enter('startRaid',{depth,orders:depth===1?25:0,energy:depth===1?15:0,gate:1})).kunta.expedition;
  assert.equal(finish(b).b.status,'won');
 }
 send(enter('openRaidChest'));
 const old=read();assert.equal(old.secretOrders,25);assert.equal(old.dojo.energy,65);
 assert.throws(()=>begin({orders:0,energy:0}),{code:'EXPEDITION_RAID_PRICE'});
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
 assert.deepEqual(old,read());
 const first=begin();assert.deepEqual(first.entry,{orders:25,energy:15});
 send(request('leaveExpedition',{expeditionId:first.id}));
 assert.equal(progress().wins.length,0);
 for(const stage of spec.stages){
  const b=begin();assert.equal(b.target.name,stage.name);
  assert.deepEqual(b.entry,{orders:0,energy:0});
  const {b:end,last}=finish(b);
  assert.equal(end.status,'won');assert.equal(end.receipt.drop,undefined);
  assert.equal(send(last).replayed,true);assert.equal(progress().wins.length,stage.depth);
 }
 assert.equal(stock(),0);assert.equal(read().secretOrders,0);assert.equal(read().dojo.energy,50);
 assert.equal(read().totalXp,old.totalXp+90);
 const cmd=chest(),prize=send(cmd).chest;
 assert.equal(prize.name,'积木块');assert.equal(stock(),3);
 assert.equal(read().bag.some(m=>m.itemId===spec.mask),prize.maskResult==='won');
 assert.deepEqual(send(cmd).chest,prize);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
 assert.equal(read().relicStock['64000003'],3);assert.deepEqual(read().raids[1],old.raids[1]);
 assert.deepEqual(read().explored,old.explored);assert.equal(count('raidChest'),2);
});

test('夺回实验楼 · 已有操场记录可直接选择实验楼，不依赖教学楼开箱，也不改六关',t=>{
 const g=setup(t,5);g.seed();playground(g);
 assert.equal(g.read().raids,undefined);assert.equal(g.begin().target.name,'二氧化碳');
 assert.equal(g.read().secretOrders,0);assert.equal(g.read().dojo.energy,65);
 assert.equal(g.read().raids[1],undefined);assert.equal(Object.keys(g.read().explored).length,4);
});

test('六月副本 · 实验楼与六关执行同一时段，午间过场不变价，开箱不多给经验',t=>{
 const g=setup(t,5),{seed,now,tick,read,begin,finish,send,progress,chest}=g;
 tick(Date.parse('2013-06-19T15:55:00+08:00')-now());
 seed(25,100,220);playground(g);
 assert.equal(read().totalXp,260);assert.equal(read().expedition.receipt.dungeonXp,undefined);
 for(const [clock,reward] of [['15:59:59.999',30],['16:03:00',20],['18:00:00',50],['19:59:59.999',60]]){
  tick(Date.parse('2013-06-19T'+clock+'+08:00')-now());
  const {b,last}=finish(begin());
  assert.equal(b.receipt.xpAdded,reward);assert.equal(b.receipt.dungeonXp,reward===20?undefined:2);
  assert.equal(progress().wins.at(-1).dungeonXp,b.receipt.dungeonXp);
  assert.equal(send(last).replayed,true);
 }
 assert.equal(read().totalXp,420);assert.equal(read().secretOrders,0);
 assert.equal(send(chest()).chest.quantity,3);assert.equal(read().totalXp,420);
});

test('龙骨沙丘 · 同在砂砾荒漠，热刺迷城的胜绩、普通六关和宝箱均分开',t=>{
 const {spec,seed,send,read,start,begin,finish,progress,stock,chest,count,request}=setup(t,7);
 seed(50,90,1740);
 assert.equal(spec.dune.range,'45–50');
 assert.equal(spec.mask,'mask:boss-7-1');
 assert.deepEqual(spec.stages.map(s=>s.art),['sandwing','redruff','vulture']);
 const cactus=send(start({areaId:4,orders:50,energy:30})).kunta.expedition;
 finish(cactus);
 const regular=send(request('startExpedition',{areaId:7,depth:1,gate:1,expectedRevision:read().revision})).kunta.expedition;
 finish(regular);
 const old=read();assert.equal(old.raids[4].wins.length,1);assert.equal(stock(),3);
 assert.equal(old.secretOrders,0);assert.equal(progress(),undefined);
 assert.throws(()=>begin({depth:2}),{code:'EXPEDITION_RAID_DEPTH'});
 assert.throws(()=>begin({orders:50,energy:30}),{code:'EXPEDITION_RAID_TERMS'});
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
 const first=begin();assert.deepEqual(first.entry,{orders:0,energy:0});
 send(request('leaveExpedition',{expeditionId:first.id}));
 assert.equal(progress().wins.length,0);
 for(const [i,enemy] of spec.stages.entries()){
  const b=begin({gate:4});assert.equal(b.target.key,'raid:7:'+(i+1));assert.equal(b.target.name,enemy.name);
  const {b:end,last}=finish(b);
  assert.equal(end.receipt.xpAdded,15+5*i);assert.equal(send(last).replayed,true);
  assert.equal(progress().wins.length,i+1);
  if(i<2)assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_INCOMPLETE'});
 }
 const open=chest(),reward=send(open).chest;
 assert.equal(reward.name,'钻石砂');assert.equal(stock(),6);
 assert.ok(['won','miss','complete'].includes(reward.maskResult));
 assert.equal(read().bag.some(m=>m.itemId===spec.mask),reward.maskResult!=='miss');
 assert.equal(read().totalXp,old.totalXp+60);assert.deepEqual(read().explored,old.explored);
 assert.deepEqual(read().raids[4],old.raids[4]);assert.equal(read().secretOrders,0);
 assert.equal(read().dojo.energy,old.dojo.energy);
 assert.deepEqual(send(open).chest,reward);assert.equal(count('raidChest'),1);
 assert.throws(()=>send(chest()),{code:'EXPEDITION_RAID_TAKEN'});
 assert.throws(()=>begin({depth:1}),{code:'EXPEDITION_RAID_COMPLETE'});
 assert.equal(stock(),6);
});
