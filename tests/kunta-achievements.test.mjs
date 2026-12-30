import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {expeditionCatalog,expeditionStages} from '../server/expedition-catalog.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {createStore} from '../server/store.mjs';

function setup(t){
 const g=sceneActivity(t),{player,store,tick,db}=g;
 const a=player('豆子勇士','midao'),b=player('小勇士','1');
 const {account,context}=a;
 const state=()=>store.getKunta(account,context).kunta;
 const read=(who=a)=>store.getAchievements(who.account,who.context).achievements;
 const group=(id,who)=>read(who).groups.find(x=>x.id===id);
 const body=id=>{
  const {scene,server}=read();
  return {action:'collect',id,confirmed:true,ticket:group(id).ticket,requestId:randomUUID(),scene,server};
 };
 const send=(cmd,who=a)=>store.achievementAction(who.account,cmd,who.context);
 const act=(action,input={})=>store.kuntaAction(account,{action,requestId:randomUUID(),...input},context).kunta;
 const wall=()=>store.getMedals(account,context).wall;
 const medal=n=>store.medalsAction(account,{action:'claim',id:'trial-area-'+n,
   requestId:randomUUID(),ticket:wall().ticket},context);
 function enroll(){
  store.yinweiMissionAction(account,{action:'guard',missionId:1},context);
  act('enroll',{expectedRevision:0});
 }
 function win(areaId,depth){
  let x=act('startExpedition',{areaId,depth,gate:1,expectedRevision:state().revision}).expedition;
  while(x.status==='active'){
   tick(401);assert.ok(x.turn<60);
   x=act('expeditionTurn',{expeditionId:x.id,turn:x.turn,move:x.turn===4?'focus':'attack'}).expedition;
  }
  assert.equal(x.status,'won',areaId+' / '+depth);
  assert.equal(x.receipt.first,true);
 }
 // Partial archive fixtures for the transaction and request tests below.
 // The main test completes all 84 stages with actual turns.
 function historical(n){
  for(const s of expeditionStages(n))db.prepare("INSERT INTO kunta_events VALUES(?,'expedition',?,1,?,?)").run(
   account,randomUUID(),JSON.stringify({kind:'expedition',outcome:'won',first:true,key:s.key,areaId:n,depth:s.depth,itemId:s.itemId}),g.now());
  medal(n);
 }
 return {...g,a,b,account,context,act,win,enroll,medal,body,send,group,state,read,historical};
}

test('成就达人 · 真正打完十四处共八十四关，领取十四枚勋章和五组奖励，装备和使用后不再补发',t=>{
 const {a,b,store,account,context,tick,enroll,act,win,state,medal,group,send,body,read}=setup(t);
 assert.equal(read().enrolled,false);enroll();
 const plan=read().groups;
 assert.deepEqual(plan.map(r=>r.needs.map(x=>Number(x.id.slice(11)))),[[1,5],[2,11,3],[4,12,7],[6,13,10],[8,14,9]]);
 assert.deepEqual(plan.map(r=>[r.reward.name,r.reward.tonic]),[
  ['万能蒸锅','人参叶'],['大白兔牙','马鞭草'],['狼牙','枸杞'],['章鱼嘴','番红花'],['英雄套装',undefined]
 ]);
 let first=0;
 for(const r of expeditionCatalog().areas.filter(r=>!r.field)){
  tick(5400000);
  if(r.id===6){
   a.visit('matou');store.rentQuayGear(account,{item:'shark',days:1,requestId:randomUUID()},context);
  }
  if(r.id===9){
   a.visit('mall');store.claimGift(account,'space',context);store.updateProfile(account,{outfit:{hat:'space'}});
  }
  a.visit(r.scene);
  for(const s of r.stages){win(s.id,s.depth);first++;}
  const needs=()=>read().groups.flatMap(x=>x.needs).find(row=>row.id==='trial-area-'+r.id);
  assert.equal(needs().count,6);assert.ok(needs().eligible&&!needs().owned);
  if(r.id===5)assert.equal(group('school').ticket,undefined);
  medal(r.id);assert.equal(needs().owned,true);
 }
 assert.equal(first,84);
 assert.equal(read(b).groups.some(r=>r.ready||r.needs.some(m=>m.owned||m.count)),false);
 assert.ok(read().groups.every(r=>r.ready));
 a.visit('1',20);
 const old=state(),before=a.profile(),one=body('school'),two=body('swamp');
 for(const {id,reward:r} of plan){
  const cmd=id==='school'?one:body(id),out=send(cmd);
  assert.equal(out.replayed,false);assert.deepEqual(group(id).receipt,out.receipt);
  assert.equal(group(id).ticket,undefined);
  assert.deepEqual(out.profile.inventory.medals,before.inventory.medals);
  assert.equal(out.profile.coins,before.coins);
  assert.equal(out.profile.outfit.hat,before.outfit.hat);
  if(id==='school')assert.throws(()=>send(two),{code:'ACHIEVEMENT_STALE'});
  if(r.hat){
   const rows=out.profile.inventory.caps.filter(c=>c[0]==='10372');
   assert.deepEqual(rows,[['10372','英雄套装',0,'Infinity','achievement-v1']]);
   assert.equal(fleaItemDescriptor('caps',rows[0]),null);
   continue;
  }
  const found=state().bag.filter(item=>item.itemId===r.itemId);
  assert.equal(found.length,10);assert.equal(new Set(found.map(i=>i.instanceId)).size,10);
  assert.equal(out.receipt.after-out.receipt.before,100);
  assert.deepEqual(out.profile.inventory.items.slice(-3),Array.from({length:3},()=>[r.tonic,r.tonicId,3]));
 }
 assert.equal(state().secretOrders,old.secretOrders+400);
 assert.equal(state().bag.length,old.bag.length+40);
 assert.equal(state().totalXp,old.totalXp);
 assert.equal(send(one).replayed,true);
 assert.throws(()=>send({...one,requestId:randomUUID()}),{code:'ACHIEVEMENT_TAKEN'});
 store.updateProfile(account,{outfit:{hat:'10372'}});assert.equal(a.profile().outfit.hat,'10372');
 const tooth=state().bag.find(r=>r.itemId==='local:rabbit-tooth');
 const equipped=act('equip',{slot:'talisman',expectedRevision:state().revision,instanceId:tooth.instanceId});
 assert.equal(equipped.loadout.talisman.name,'大白兔牙');
 a.visit('meditationRoom');
 const beforeEnergy=state().dojo.energy;
 act('useTonic',{itemId:'60040005',expectedRevision:state().revision});
 assert.equal(state().dojo.energy,beforeEnergy+20);
 a.visit('1',20);assert.equal(send(one).replayed,true);
 assert.equal(a.profile().inventory.items.filter(r=>r[1]==='60040005').length,2);
});

test('成就达人 · 核对真实场景、账号、每一枚勋章、首胜、战斗状态和领奖明细',t=>{
 const {a,b,actors,db,store,account,context,read,enroll,group,send,historical,body,act,state}=setup(t);
 enroll();historical(1);historical(5);
 const good=body('school'),wrong={...good,ticket:'a'.repeat(32)};
 assert.throws(()=>store.getAchievements(account,b.context),{code:'ACHIEVEMENT_ROOM'});
 const live=actors.get(account);
 for(const diff of [{owner:'visit'},{teamId:7},{scene:'4'},{server:20}]){
  actors.set(account,{...live,...diff});
  assert.throws(()=>send(good),{code:'ACHIEVEMENT_ROOM'});
 }
 actors.set(account,live);
 for(const diff of [{action:'claim'},{confirmed:0},{reward:{hat:'10372'}},{name:'英雄套装'},{id:'toString'},
   {orders:1000},{medals:[]},{requestId:''},{scene:1},{server:'1'},{account:b.account}]){
  assert.throws(()=>send({...good,...diff}),{code:'ACHIEVEMENT_FORM'});
 }
 assert.throws(()=>send(wrong),{code:'ACHIEVEMENT_STALE'});
 assert.throws(()=>send({...good,id:'hero'}),{code:'ACHIEVEMENT_MEDALS'});
 b.visit('midao');assert.throws(()=>send(good,b),{code:'ACHIEVEMENT_MEDALS'});
 assert.equal(read(b).enrolled,false);
 a.visit('1',20);assert.throws(()=>send(good),{code:'ACHIEVEMENT_PLACE'});
 a.visit('boxSchool');
 act('startExpedition',{areaId:1,depth:1,gate:1,expectedRevision:state().revision});
 assert.throws(()=>send(body('school')),{code:'KUNTA_BUSY'});
 const p=a.profile();p.inventory.medals=['trial-area-1'];
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
 assert.equal(group('school').ready,false);
 p.inventory.medals.push('trial-area-5');
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
 db.prepare("DELETE FROM kunta_events WHERE account=? AND source_kind='expedition' AND json_extract(payload,'$.depth')=6").run(account);
 assert.equal(group('school').ready,false);
 assert.equal(group('school').needs[0].count,5);
 assert.equal(db.prepare('SELECT count(*) n FROM kunta_achievements').get().n,0);
});
test('成就达人 · 只有两个空位、已持有同款帽、密令溢出、保存失败均不留下部分奖励',t=>{
 const {a,db,account,enroll,group,body,send,state,historical}=setup(t);
 enroll();for(const id of [1,5,8,14,9])historical(id);
 const p=a.profile(),k=state(),cmd=body('school'),hat=body('hero');
 const patch=changes=>db.prepare('UPDATE users SET profile=? WHERE account=?')
   .run(JSON.stringify({...p,inventory:{...p.inventory,...changes}}),account);
 patch({items:Array.from({length:9998},()=>['星星','12102',3])});
 assert.throws(()=>send(cmd),{code:'ACHIEVEMENT_BAG'});
 patch({caps:[...p.inventory.caps,['10372','英雄套装',0,'Infinity']]});
 assert.throws(()=>send(hat),{code:'ACHIEVEMENT_TAKEN'});
 patch({});
 const orders=n=>db.prepare("UPDATE kunta_state SET data=json_set(data,'$.secretOrders',?) WHERE account=?").run(n,account);
 orders(Number.MAX_SAFE_INTEGER);assert.throws(()=>send(body('school')),{code:'ACHIEVEMENT_ORDERS'});
 orders(k.secretOrders);
 db.exec("CREATE TRIGGER partial BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'failed_505'); END");
 assert.throws(()=>send(cmd),/failed_505/);
 assert.throws(()=>send(hat),/failed_505/);
 db.exec('DROP TRIGGER partial');
 assert.deepEqual(a.profile().inventory,p.inventory);
 assert.equal(state().bag.length,k.bag.length);assert.equal(state().secretOrders,k.secretOrders);
 assert.ok(group('school').ready&&group('hero').ready);
 assert.equal(send(cmd).receipt.after,k.secretOrders+100);
 assert.throws(()=>send({...hat,requestId:cmd.requestId}),{code:'ACHIEVEMENT_REUSED'});
});
test('成就达人 · 旧数字战甲帽可穿脱，背包、载具错档不算帽',t=>{
 const {store,db,a,account}=setup(t),p=a.profile(),wear=hat=>store.updateProfile(account,{outfit:{hat}});
 const patch=inventory=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify({...p,inventory:{...p.inventory,...inventory}}),account);
 for(const id of ['10373',10373]){
  const row=[id,'旧战甲',0,'Infinity'];
  patch({transports:[row],items:[['旧战甲',id,3]]});
  assert.throws(()=>wear('10373'),{code:'ITEM_NOT_OWNED'});
  patch({caps:[row]});wear('10373');assert.equal(a.profile().outfit.hat,'10373');
  assert.deepEqual(a.profile().inventory.caps,[row]);wear('default');
 }
});

test('成就达人 · 接口重复确认、隔日重开只认本人同一单，另一人看不到试炼和领奖记录',async t=>{
 const g=setup(t),{a,b,db,filename,actors,account,context,now,body,tick,enroll,historical}=g;
 const api=await activityApi(t,g),path='achievements';
 assert.equal((await api(null,path)).status,401);
 enroll();historical(1);historical(5);a.visit('1',20);
 const cmd=body('school'),write=input=>api(a,path+'/action',input);
 const r=await Promise.all([write(cmd),write(cmd),write({...cmd,requestId:randomUUID()})]);
 const hit=r.find(x=>x.replayed===false);
 assert.equal(r.filter(x=>x.replayed===false).length,1);
 assert.equal(r.find(x=>x.status===409).code,'ACHIEVEMENT_TAKEN');
 assert.equal((await api(b,path)).achievements.groups[0].receipt,undefined);
 tick(86400000);
 const store=createStore({filename,now,getLiveActor:(id,ctx)=>actors.get(id)?.sessionId===ctx?.sessionId?actors.get(id):null});
 try{
  const replay=store.achievementAction(account,{...cmd,requestId:hit.receipt.requestId},context);
  assert.deepEqual(replay.receipt,hit.receipt);assert.equal(replay.replayed,true);
  assert.equal(store.getKunta(account,context).kunta.bag.filter(r=>r.itemId==='relic:61020043').length,10);
  assert.equal(db.prepare('SELECT count(*) n FROM kunta_achievements').get().n,1);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
 }finally{store.close();}
});
