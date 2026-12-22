import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {expeditionCatalog} from '../server/expedition-catalog.mjs';
import {readFileSync} from 'node:fs';
const stops=['boxSchool','illusionSwamp','gravelDesert','deepSea','jurassicForest','blackHole'];
function fixture(t,options){
  const x=sceneActivity(t,options),a=x.player('探险队员','1');
  const read=()=>x.store.getTrailGift(a.account,a.context);
  const take=body=>x.store.trailGiftAction(a.account,body,a.context);
  const req=()=>({action:'claim',ticket:read().trail.ticket,requestId:randomUUID()});
  const guard=()=>{
    a.visit('midao');x.store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
    x.store.kuntaAction(a.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0});
  };
  const wear=id=>x.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?),'$.outfit.hat',?) WHERE account=?").run(
    JSON.stringify([[id,id,0,'Infinity']]),id,a.account);
  return {...x,a,read,take,req,guard,wear};
}
test('六处路线与十四条副本相同；礼包单独出现、首领装备，次日发卡，不能跨服重领',t=>{
  const {a,read,take,req,guard,wear,store,tick,db}=fixture(t);
  const scenes=JSON.parse(readFileSync('public/legacy/local-scenes.js','utf8').match(/const SCENES = (.*);/)[1]);
  assert.deepEqual([...new Set(expeditionCatalog().areas.filter(r=>!r.field).map(r=>r.scene))].sort(),[...stops].sort());
  assert.deepEqual(Object.values(scenes).filter(r=>r.ops.some(o=>o.id==='trailGift')).map(r=>r.id).sort(),[...stops].sort());
  assert.equal(read().trail.enrolled,false);assert.equal(read().trail.stops.length,6);
  a.visit('boxSchool');assert.throws(()=>take(req()),{code:'TRAIL_GIFT_ENROLL'});
  guard();assert.throws(()=>take(req()),{code:'TRAIL_GIFT_STOP'});
  const money=a.profile().coins;
  for(const [i,stop] of stops.entries()){
    const hat={deepSea:'10033',blackHole:'10007'}[stop];
    if(hat)wear(hat);a.visit(stop);
    const v=read().trail;
    assert.equal(v.stops.filter(row=>row.claimed).length,i);
    assert.equal(v.stops[i].kind,'gear');
    const body=req(),result=take(body);
    assert.equal(result.trail.stops[i].claimed,true);assert.equal(result.receipt.name,v.stops[i].name);
    assert.equal(result.kuntaUpdated.revision,i+2);assert.equal(take(body).replayed,true);
    assert.equal(take(body).kuntaUpdated,undefined);
    a.visit(stop,2);assert.throws(()=>take(req()),{code:'TRAIL_GIFT_CLAIMED'});
  }
  assert.equal(read().trail.stops.filter(r=>r.claimed).length,6);
  assert.equal(a.profile().coins,money);
  const stale=req();tick(86400000);assert.throws(()=>take(stale),{code:'TRAIL_GIFT_STALE'});
  assert.equal(read().trail.stops.filter(r=>r.claimed).length,0);
  const card=take(req());assert.equal(card.receipt.kind,'card');assert.equal(card.receipt.left,1);
  assert.equal(card.trail.stops[5].name,card.receipt.name);
  assert.equal(db.prepare("SELECT count(*) n FROM kunta_items WHERE acquired_receipt_id LIKE 'trail-gift:%'").get().n,6);
  const me=store.getKunta(a.account).kunta;
  assert.equal(me.supplies.stock[card.receipt.itemId],1);assert.equal(me.supplies.active,null);
  assert.equal(me.bag.filter(r=>r.itemId.startsWith('relic:')&&r.equippedSlot===null).length,6);
});
test('探险礼包 HTTP 核对场景、密道资格、实穿鲨鱼帽和头盔；领错房、旧请求和并行确认',async t=>{
  const x=fixture(t),{a,guard,req,read,wear,actors}=x,call=await activityApi(t,x);
  const post=(body,who=a)=>call(who,'trail-gift/action',body);
  guard();a.visit('boxSchool');
  const first=await call(a,'trail-gift');assert.equal(first.status,200);
  const old=req();assert.equal((await post({...old,itemId:'61020013'})).status,400);
  assert.equal((await post(old,x.player('另一位','boxSchool'))).status,409);
  a.visit('gravelDesert');assert.equal((await post(old)).code,'TRAIL_GIFT_STALE');
  a.visit('deepSea');assert.equal(read().trail.need,'鲨鱼帽');assert.equal((await post(req())).status,409);
  wear('shark');const body=req();
  const results=await Promise.all([post(body),post(body)]);
  assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);
  assert.equal((await post({...body,ticket:req().ticket})).code,'TRAIL_GIFT_CONFLICT');
  a.visit('blackHole');assert.equal(read().trail.need,'太空头盔');assert.equal((await post(req())).status,409);
  actors.delete(a.account);assert.equal((await call(a,'trail-gift')).code,'TRAIL_GIFT_ROOM');
});
test('已合成过装备发战斗卡而非重复装备，写入失败不消耗资格，卡满保留当日资格',t=>{
  const {a,req,read,take,db,guard,tick}=fixture(t);guard();a.visit('boxSchool');
  const gift=read().trail.stops[0];
  db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(a.account,randomUUID(),gift.itemId,'handmade');
  const before=read().trail.stops[0];assert.equal(before.kind,'card');
  db.exec("CREATE TRIGGER fail_trail BEFORE INSERT ON kunta_events WHEN NEW.source_kind='trail-gift' BEGIN SELECT RAISE(ABORT,'fail-gift'); END");
  const body=req();assert.throws(()=>take(body),/fail-gift/);db.exec('DROP TRIGGER fail_trail');
  assert.equal(take(body).receipt.left,1);tick(86400000);
  db.prepare("UPDATE kunta_state SET data=json_set(data,'$.cardStock',json(?)) WHERE account=?").run(JSON.stringify({[before.itemId]:100}),a.account);
  assert.throws(()=>take(req()),{code:'TRAIL_GIFT_FULL'});assert.equal(read().trail.stops[0].claimed,false);
});
test('每日隐卫探险之旅：现场领取需确认；指路只换场景，不自动代领',async t=>{
  const x=fixture(t),{a,guard}=x,call=await activityApi(t,x);guard();a.visit('boxSchool');
  const ui=counter('trail-gift','boxSchool','',{},a.profile());
  await ui.reply(await call(a,'trail-gift'));ui.btn('领取盒子校园礼包').click();ui.btn('再想想').click();assert.equal(ui.requests.length,1);
  ui.btn('领取盒子校园礼包').click();ui.btn('确定').click();
  const response=await call(a,'trail-gift/action',ui.requests.at(-1).body);
  assert.equal(response.status,200);assert.equal(response.kuntaUpdated,undefined);
  await ui.reply(response);
  assert.match(ui.byId('hint').textContent,/2B铅笔/);assert.equal(ui.adopted.length,0);
  ui.btn('前往迷幻沼泽').click();assert.equal(ui.requests.length,2);
  assert.equal(ui.messages[0].destination,'illusionSwamp');assert.equal(ui.messages[0].target.scene,'boxSchool');
});

test('中央车站新入口和六枚 GO 依次指向首个未领地点，旧进度、重访、跨日和未登记各自保留',async t=>{
  const x=fixture(t),{a,read,take,req,guard,wear,tick}=x;
  const scenes=JSON.parse(readFileSync('public/legacy/local-scenes.js','utf8').match(/const SCENES = (.*);/)[1]);
  assert.deepEqual(Object.values(scenes).filter(s=>s.ops.some(o=>o.id==='trailStart')).map(s=>s.id),['1']);
  const titles=read().trail.stops.map(s=>s.title);
  async function handBook(){
    const ui=counter('trail-gift',a.profile().scene,'',{},a.profile());
    await ui.reply({...read(),status:200});
    return ui;
  }
  const guest=await handBook();
  assert.ok(guest.btn('前往密道'));assert.equal(guest.btn('下一站 · 盒子校园'),undefined);
  guard();a.visit('1');
  const fresh=await handBook();
  for(const title of titles)assert.equal(fresh.btn('前往'+title).textContent,'GO');
  fresh.btn('下一站 · 盒子校园').click();fresh.btn('前往黑洞').click();
  assert.equal(fresh.messages.length,1);assert.equal(fresh.messages[0].destination,'boxSchool');
  assert.equal(fresh.messages[0].target.scene,'1');assert.equal(fresh.requests.length,1);
  a.visit('gravelDesert');take(req());
  for(const i of [0,1,3,4,5]){
    a.visit('1');
    const ui=await handBook();
    assert.equal(ui.btn('前往砂砾荒漠').textContent,'重访');
    ui.btn('下一站 · '+titles[i]).click();
    assert.equal(ui.messages[0].destination,stops[i]);assert.equal(ui.requests.length,1);
    if(i===3||i===5)wear(i===3?'10033':'10007');
    a.visit(stops[i]);
    const here=await handBook();
    assert.equal(here.btn('下一站 · '+titles[i]),undefined);
    assert.equal(here.btn('领取'+titles[i]+'礼包').disabled,false);
    take(req());
  }
  a.visit('1');const done=await handBook();
  assert.match(done.byId('hint').textContent,/六站都领齐/);
  assert.equal(done.elements.some(el=>el.isConnected&&el.textContent.startsWith('下一站')),false);
  tick(86400000);
  assert.ok((await handBook()).btn('下一站 · 盒子校园'));
});
