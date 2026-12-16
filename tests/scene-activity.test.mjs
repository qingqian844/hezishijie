import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {activityApi,sceneActivity} from './helpers/scene-activity.mjs';

async function merchant(t){
  const x=sceneActivity(t),a=x.player('路上的盒子','midao'),b=x.player('路边的盒子','3');
  const {store}=x,profiles=[],updates=[];
  const req=await activityApi(t,x,{onProfile:p=>profiles.push(p.account),onKunta:(account,revision)=>updates.push([account,revision])});
  const read=(who=a)=>req(who,'kunta/merchant');
  const send=(body,who=a)=>req(who,'kunta/action',body);
  const guard=()=>store.getKunta(a.account).kunta;
  const sale=(fields={})=>({action:'sellMaterial',itemId:'64000001',scene:'3',server:1,requestId:randomUUID(),expectedRevision:guard().revision,...fields});
  const act=body=>store.kuntaAction(a.account,{requestId:randomUUID(),expectedRevision:guard()?.revision??0,...body});
  store.yinweiMissionAction(a.account,{action:'guard',missionId:1});act({action:'enroll'});
  a.visit('meditationRoom');const job=act({action:'startTraining',courseId:1}).trainingReceipt;
  x.tick(3600001);act({action:'claimTraining',trainingId:job.trainingId});
  a.visit('3');a.mission('1032',3);
  return {...x,read,send,guard,sale,a,b,req,profiles,updates};
}

test('路易88：用真实训练所得完成城西轶事，两个相同请求只扣一份材料，任务奖励仍须另领',async t=>{
  const {read,send,sale,a,b,guard,profiles,updates,store}=await merchant(t);
  const shop=await read(),coins=a.profile().coins,gear=guard().bag;
  assert.equal(shop.status,200);assert.equal(shop.enrolled,true);
  assert.deepEqual(shop.offers.map(i=>[i.itemId,i.name,i.count,i.price]),[['64000001','橡皮筋',5,3],['64000002','臭臭泥',1,6]]);
  assert.equal((await read(b)).enrolled,false);
  assert.equal(a.progress().status,'active');
  assert.throws(()=>store.recordTrustedAction(a.account,'specialAction',{action:'yinweiSale',receiptId:randomUUID(),success:true}),{code:'MISSION_EVIDENCE'});
  const body=sale(),r=await Promise.all([send(body),send(body)]);
  assert.deepEqual(r.map(v=>v.status),[200,200]);assert.equal(r.filter(v=>v.replayed).length,1);
  for(const v of r){
    assert.equal(v.advanced,true);assert.equal(v.sale.coinsAdded,3);
    assert.equal(v.profile.coins,coins+3);assert.equal(v.merchant.offers[0].count,4);
    assert.equal(v.kuntaUpdated,undefined);
  }
  assert.equal(a.progress().status,'ready');assert.equal(a.profile().coins,coins+3);
  assert.deepEqual(profiles,[a.account]);assert.deepEqual(updates,[[a.account,shop.revision+1]]);
  assert.equal((await send({...body,itemId:'64000002'})).status,409);
  assert.equal((await send({...body,requestId:randomUUID()})).status,409);
  const mud=await send(sale({itemId:'64000002'}));
  assert.equal(mud.status,200);assert.equal(mud.advanced,false);assert.equal(guard().dojo.mud,0);
  assert.equal((await send(sale({itemId:'64000002'}))).status,409);
  const replay=await send(body);assert.equal(replay.profile.coins,coins+9);assert.equal(replay.merchant.offers[1].count,0);
  assert.deepEqual(guard().bag,gear);assert.equal(guard().dojo.bands,4);
  assert.equal(store.missionAction(a.account,{action:'claim',missionId:'1032'}).reward.coins,240);
  assert.equal(a.profile().coins,coins+249);
});

test('隐卫材料收购：海滩可交易但不能交城西任务；核对会话、场景、服务器、材料和版本',async t=>{
  const {req,a,b,send,sale,read,guard,actors}=await merchant(t);
  const coins=a.profile().coins;
  assert.equal((await req(null,'kunta/merchant')).status,401);
  assert.equal((await req(a,'kunta/merchant?who=x')).status,400);
  assert.equal((await send(sale({expectedRevision:0}),b)).status,409);
  for(const fields of [{price:500},{quantity:3},{itemId:'local:wood'},{itemId:'60040002'},{itemId:'constructor'},{itemId:64000001},{earned:1000},{expectedRevision:'3'}])
    assert.equal((await send(sale(fields))).status,400);
  const live=actors.get(a.account);
  for(const extra of [{scene:'beach'},{server:2},{sessionId:'other'}]){
    actors.set(a.account,{...live,...extra});
    assert.equal((await read()).status,409);assert.equal((await send(sale())).status,409);
  }
  a.visit('tower1F');assert.equal((await read()).status,409);
  a.visit('beach',2);assert.equal((await send(sale())).status,409);
  assert.equal((await send(sale({scene:'beach'}))).status,409);
  assert.equal(guard().dojo.bands,5);assert.equal(a.profile().coins,coins);
  const body=sale({scene:'beach',server:2}),v=await send(body);
  assert.equal(v.status,200);assert.equal(v.advanced,false);assert.equal(v.merchant.scene,'beach');
  a.visit('3');assert.equal((await send(body)).status,409);
  assert.equal(a.progress().status,'active');assert.equal(guard().dojo.bands,4);
  assert.equal(a.profile().coins,coins+3);
});

test('收购交易：余额上限回滚材料、任务、版本与回执，余额恢复后原请求可用',async t=>{
  const {a,db,send,sale,guard}=await merchant(t);
  const set=coins=>db.prepare("UPDATE users SET profile=json_set(profile,'$.coins',?) WHERE account=?").run(coins,a.account);
  const body=sale();set(1000000000);assert.equal((await send(body)).status,400);
  assert.equal(a.progress().status,'active');assert.equal(guard().dojo.bands,5);
  assert.equal(guard().revision,body.expectedRevision);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM kunta_events WHERE source_kind='merchant'").get().n,0);
  set(23);const v=await send(body);assert.equal(v.advanced,true);assert.equal(v.profile.coins,26);
});

test('包裹、包子铺双版本、24 点与农舍的任务只认本步骤开局并正常取得的成绩',async t=>{
  const x=sceneActivity(t),req=await activityApi(t,x);
  for(const [scene,id,index,gameId,score,coins] of [
    ['mail','1026',1,'mailhelper',3,0],['baozipu','1033',2,'catchbaozi',2,2],
    ['baozipu','1033',2,'dumplings',80,4],['coffee','1035',2,'24point',1,10],
    ['nongshe','1042',2,'jiaozi',7,7]
  ]){
    const a=x.player('分拣能手',scene);
    const start=async()=>{const r=await req(a,'rewards/start',{gameId});assert.equal(r.status,200);x.tick(20000);return r.ticket;};
    const claim=(ticket,points=score)=>req(a,'rewards/claim',{ticket,score:points});
    const old=await start();a.mission(id,index);
    assert.equal((await claim(old)).taskAdvanced,undefined);
    assert.throws(()=>x.store.recordTrustedAction(a.account,'gameSettled',{gameId,roundId:randomUUID(),score,completed:true}),{code:'MISSION_EVIDENCE'});
    assert.equal((await claim(await start(),0)).taskAdvanced,undefined);
    a.visit('3');const elsewhere=await start();a.visit(scene);
    assert.equal((await claim(elsewhere)).taskAdvanced,undefined);
    const away=await start();a.visit('3');assert.equal((await claim(away)).taskAdvanced,undefined);
    a.visit(scene);assert.equal(a.progress().stepIndex,index);
    const ticket=await start(),before=a.profile().coins;
    const r=await claim(ticket);assert.equal(r.taskAdvanced,true,gameId);
    assert.equal(a.profile().coins,before+coins);assert.equal(a.progress().stepIndex,index+1);
    assert.equal((await claim(ticket)).status,409);assert.equal(a.profile().coins,before+coins);
  }
});

test('包一笼的 dumplings 不是食神饺子会，奖励互不冒认，不影响续玩和清理旧票',t=>{
  const x=sceneActivity(t),a=x.player('包子师傅','nongshe');a.mission('1042',2);
  const first=x.store.startReward(a.account,'dumplings');x.tick(20000);
  assert.equal(x.store.claimReward(a.account,first.ticket,150).taskAdvanced,undefined);
  assert.equal(a.progress().stepIndex,2);
  const start=()=>x.store.startReward(a.account,'jiaozi'),count=()=>x.db.prepare('SELECT count(*) AS n FROM mission_game_starts').get().n;
  start();x.tick(20000);const live=start();assert.equal(count(),1);
  x.tick(20000);assert.equal(x.store.claimReward(a.account,live.ticket,10).taskAdvanced,true);
  assert.equal(a.progress().status,'ready');
});
