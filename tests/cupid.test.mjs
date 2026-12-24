import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import counter from './helpers/scene-counter.cjs';
import {createStore} from '../server/store.mjs';

function setup(t,options){
 const x=sceneActivity(t,options),{store,tick,actors}=x;
 const a=x.player('落叶小盒','1'),{account,context}=a,b=x.player('树枝小盒','1');
 const get=(p=a)=>store.getCupid(p.account,p.context);
 const order=action=>({action,confirmed:true,ticket:get().cupid.ticket,requestId:randomUUID()});
 const submit=body=>store.cupidAction(account,body,context);
 const enterFarm=(owner=account)=>{
  a.visit('farm');actors.get(account).owner=owner;
  store.savePosition(account,{scene:'farm',server:1,visitOwner:owner});
 };
 const farm=body=>store.farmAction(account,body,context);
 function plant(plot=0){
  const cropId='22000002';farm({action:'buy',cropId});
  return {action:'harvest',...farm({action:'sow',cropId,plot}).planting};
 }
 function grow(){
  const harvest=plant();tick(1800000);
  return farm(harvest);
 }
 const k=()=>store.getKunta(account).kunta;
 const send=body=>store.kuntaAction(account,body,context);
 function tower(){
  a.visit('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1});
  send({action:'enroll',expectedRevision:0,requestId:randomUUID()});a.visit('tower1F');
 }
 const start=()=>send({action:'startTower',targetId:1000,requestId:randomUUID(),expectedRevision:k().revision}).kunta.tower;
 const move=b=>({action:'towerTurn',battleId:b.id,targetId:1000,move:'attack',turn:b.turn,requestId:randomUUID()});
 function finish(b=start()){
  let last;
  while(b.status==='active'){
   assert.ok(b.turn<40);tick(550);last=move(b);b=send(last).kunta.tower;
  }
  assert.equal(b.status,'won');return {b,last};
 }
 return {...x,a,b,account,context,get,order,submit,enterFarm,farm,plant,grow,tower,start,move,finish,k,send};
}
test('猪比特 · 会话同站同房，进度只来自接下求助后的收获或战斗，访客不能代办',async t=>{
 let pause=false;
 const g=setup(t,{isDeploymentDraining:()=>pause}),{a,b,get,order,actors,account,enterFarm,submit,store}=g;
 const request=await activityApi(t,g),post=(body,p=a)=>request(p,'cupid/action',body);
 assert.equal((await request(null,'cupid')).status,401);
 assert.equal((await request(a,'cupid?account=3')).status,400);
 const join=order('join');
 assert.ok(!(await request(a,'cupid')).cupid.join);
 for(const patch of [{action:'win'},{action:'harvest'},{source:'tower'},{slot:3},{confirmed:false},{itemId:'60015'}])
  assert.equal((await post({...join,...patch})).status,400);
 assert.equal((await post(join,b)).code,'CUPID_CHANGED');
 assert.equal((await request(a,'cupid/action',join,'https://invalid.example')).status,403);
 assert.throws(()=>store.getCupid(account,{}),{code:'CUPID_ROOM'});
 actors.get(account).server=2;assert.throws(()=>get(),{code:'CUPID_ROOM'});a.visit('1');
 assert.throws(()=>submit(order('claim')),{code:'CUPID_NEED'});
 enterFarm(b.account);assert.equal(get().cupid.home,false);
 assert.throws(()=>submit(order('join')),{code:'CUPID_VISIT'});
 a.visit('4');assert.throws(()=>submit(join),{code:'CUPID_CHANGED'});a.visit('1');
 const result=await Promise.all([post(join),post(join)]);
 assert.equal(result.filter(v=>v.replayed===false).length,1);
 assert.equal(result[0].receipt.id,result[1].receipt.id);
 assert.throws(()=>submit({...join,action:'claim'}),{code:'CUPID_CONFLICT'});
 assert.throws(()=>submit(order('join')),{code:'CUPID_TAKEN'});
 pause=true;assert.ok(submit(join).replayed);assert.throws(()=>submit(order('claim')),{code:'CUPID_PAUSE'});
 assert.equal(get(b).cupid.join,null);assert.equal(get().cupid.finds.length,0);
});

test('农场成熟才可以找回，同一块田重试、错误房间和赠送种子均不点亮，写失败整体回滚',t=>{
 const {submit,order,get,db,account,actors,enterFarm,plant,tick,farm,grow}=setup(t);
 enterFarm();assert.equal(grow().cupid,undefined);
 submit(order('join'));
 const harvest=plant();
 assert.throws(()=>farm(harvest),{code:'CROP_NOT_READY'});tick(1800000);
 db.exec("CREATE TRIGGER stop_find BEFORE INSERT ON cupid_finds BEGIN SELECT RAISE(ABORT,'blocked find');END");
 assert.throws(()=>farm(harvest),/blocked find/);db.exec('DROP TRIGGER stop_find');
 const ties=()=>db.prepare("SELECT COUNT(*) n,SUM(amount) total FROM summer_marks WHERE account=? AND kind='ties'").get(account);
 assert.deepEqual({...ties()},{n:1,total:2});
 const first=farm(harvest);assert.equal(first.cupid.slot,1);assert.equal(first.cupid.source,'farm');
 assert.match(first.message,/爱心宝宝/);
 // An in-room ordinary harvest now has an idempotent summer receipt too.
 const replay=farm(harvest);
 assert.equal(replay.replayed,true);assert.equal(replay.receiptId,first.receiptId);
 assert.deepEqual(replay.cupid,first.cupid);assert.deepEqual(replay.summer,first.summer);
 assert.deepEqual(replay.farm.produce,first.farm.produce);assert.deepEqual({...ties()},{n:2,total:4});
 assert.equal(get().cupid.finds.length,1);
 const old=actors.get(account).sessionId;actors.get(account).sessionId='gone';
 assert.throws(()=>farm(harvest),{code:'SPORTS_FARM_ROOM'});
 assert.equal(grow().cupid,undefined);assert.deepEqual({...ties()},{n:2,total:4});actors.get(account).sessionId=old;
 assert.equal(grow().cupid.slot,2);assert.equal(grow().cupid.slot,3);assert.equal(grow().cupid,undefined);
 assert.equal(get().cupid.finds.length,3);
});
test('正式塔战首尾都在场才给一瓶，半路接求助、离场和重放最后一回合均不追赠',t=>{
 const {submit,order,tower,start,send,get,finish,k,actors,account}=setup(t);
 tower();const b=start();submit(order('join'));
 assert.equal(finish(b).b.receipt.cupid,undefined);
 const c=start();send({action:'abandonTower',requestId:randomUUID(),battleId:c.id,targetId:1000});
 const d=start(),actor=actors.get(account),session=actor.sessionId;
 actor.sessionId='gone';assert.equal(finish(d).b.receipt.cupid,undefined);actor.sessionId=session;
 assert.deepEqual(get().cupid.finds,[]);
 const {b:win,last}=finish();
 assert.deepEqual(win.receipt.cupid,win.growth.cupid);assert.equal(win.receipt.cupid.slot,1);
 assert.equal(send(last).replayed,true);assert.equal(get().cupid.finds.length,1);
 finish();finish();assert.equal(k().tower.receipt.cupid.slot,3);
 assert.equal(get().cupid.available,true);
});
test('两条路线合点三瓶才领，重开只保留一顶爱之翼，旧请求不会再领或改金币',async t=>{
 const g=setup(t),{submit,order,enterFarm,grow,tower,finish,a,b,account,get,db,filename,actors,now}=g;
 submit(order('join'));enterFarm();grow();grow();assert.throws(()=>submit(order('claim')),{code:'CUPID_NEED'});
 tower();finish();assert.deepEqual(get().cupid.finds.map(v=>v.source),['farm','farm','tower']);
 const before=a.profile(),claim=order('claim');
 db.exec("CREATE TRIGGER stop_hat BEFORE INSERT ON cupid_actions WHEN NEW.action='claim' BEGIN SELECT RAISE(ABORT,'blocked hat');END");
 assert.throws(()=>submit(claim),/blocked hat/);db.exec('DROP TRIGGER stop_hat');
 assert.deepEqual(a.profile(),before);
 const request=await activityApi(t,g);
 const paid=await Promise.all([request(a,'cupid/action',claim),request(a,'cupid/action',claim)]);
 assert.equal(paid.filter(v=>v.replayed).length,1);assert.equal(paid[0].receipt.itemId,'10272');
 const after=a.profile(),items=after.inventory.caps.filter(r=>r[0]==='10272');
 assert.equal(items.length,1);assert.equal(fleaItemDescriptor('caps',items[0]),null);
 assert.equal(after.coins,before.coins);assert.equal(after.outfit.hat,before.outfit.hat);
 assert.equal(get(b).cupid.finds.length,0);assert.throws(()=>submit(order('claim')),{code:'CUPID_TAKEN'});
 const second=createStore({filename,now,getLiveActor:id=>actors.get(id)});t.after(()=>second.close());
 const check=second.cupidAction(account,claim,a.context);
 assert.equal(check.cupid.held,true);assert.equal(check.replayed,true);assert.deepEqual(check.receipt,paid[0].receipt);
 assert.equal(check.cupid.available,false);
});

test('爱心瓶只显示有效回执，取消不接任务，丢包重查同单，打开背包须有相符的帽子',async t=>{
 const {a,get,submit,order,enterFarm,grow}=setup(t);
 const open=()=>counter('cupid',a.profile().scene,'',{},a.profile());
 const ui=open();await ui.reply(get());
 ui.btn('帮帮猪比特').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
 ui.btn('帮帮猪比特').click();ui.btn('确定').click();await ui.reply(submit(ui.requests.at(-1).body));
 assert.equal(ui.adopted.length,0);ui.btn('去我的农场').click();
 assert.equal(ui.messages.at(-1).destination,'farm');assert.equal(ui.messages.at(-1).rule,'cupid');
 enterFarm();grow();grow();grow();
 const prize=open();await prize.reply(get());
 prize.btn('领取爱神大礼包').click();const yes=prize.btn('确定');yes.click();yes.click();
 const req=prize.requests.at(-1).body;assert.equal(prize.requests.length,2);
 submit(req);prize.pending.shift().reject(Error('断线'));await new Promise(resolve=>setImmediate(resolve));
 prize.btn('核对收据').click();assert.deepEqual(prize.requests.at(-1).body,req);
 await prize.reply(submit(req));assert.equal(prize.adopted.length,1);
 assert.match(prize.byId('hint').textContent,/核对原收据/);
 prize.btn('去背包试戴').click();assert.equal(prize.messages[0].destination,'10272');
 for(const edit of [
  v=>v.cupid.finds[0].slot=3,v=>v.cupid.finds[2].source='practice',v=>v.cupid.available=true,
  v=>v.cupid.claim.itemId='60015',v=>v.profile.inventory.caps=[],v=>v.cupid.claim.at=0
 ]){
  const view=open(),data=get();edit(data);await view.reply(data);
  assert.equal(view.btn('去背包试戴'),undefined);assert.equal(view.adopted.length,0);
 }
});
