import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import counter from './helpers/scene-counter.cjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const day=86400000,s='22000002',p='22000003',g='22000023',cake='61020004';
function setup(t,opts={}){
  const x=sceneActivity(t,opts),a=x.player('幽灵派对','4');
  const seed=(count=27)=>x.db.prepare('INSERT OR REPLACE INTO farms VALUES(?,?,?)').run(a.account,JSON.stringify({
    produce:{[s]:count,[p]:6,[g]:3},plots:[{id:2}],seeds:{[s]:42},old:{key:3}
  }),x.now());
  const farm=()=>JSON.parse(x.db.prepare('SELECT data FROM farms WHERE account=?').get(a.account).data);
  function enroll(){
    a.visit('midao');x.store.yinweiMissionAction(a.account,{action:'guard',missionId:1});
    x.store.kuntaAction(a.account,{action:'enroll',requestId:randomUUID(),expectedRevision:0});
    a.visit('nongshe');
  }
  const view=()=>x.store.getGhostParty(a.account,a.context).party;
  const req=(action='give',id=s)=>({action,id,requestId:randomUUID(),ticket:view().ticket});
  const submit=body=>x.store.ghostPartyAction(a.account,body,a.context);
  const act=(...args)=>submit(req(...args));
  const code=(c,fn)=>assert.throws(fn,e=>e.code===c);
  return {...x,a,view,req,submit,act,seed,farm,enroll,code};
}
test('两处派对共享贡献：仓库实扣、隐卫登记后可选、券和点灯进度独立、跨周补领女巫帽',t=>{
  const {a,seed,farm,view,act,req,submit,db,tick,enroll,code,store}=setup(t);
  assert.equal(view().enrolled,false);assert.equal(view().recipes[0].stock,0);
  seed(8);code('GHOST_PARTY_SHORT',()=>act());assert.equal(farm().produce[s],8);
  seed();const before=farm(),give=req();
  assert.equal(submit(give).party.tickets,1);assert.equal(submit(give).replayed,true);
  assert.deepEqual(farm(),{...before,produce:{[s]:18,[p]:6,[g]:3}});
  a.visit('nongshe',2);code('GHOST_PARTY_TODAY',()=>act('give',p));
  code('KUNTA_NOT_ENROLLED',()=>act('exchange',cake));assert.equal(view().tickets,1);
  enroll();const claim=req('exchange',cake),exchange=submit(claim);
  assert.equal(exchange.party.gear[0].owned,true);assert.equal(exchange.party.tickets,0);
  assert.equal(exchange.kuntaUpdated.revision,2);assert.equal(submit(claim).kuntaUpdated,undefined);
  code('GHOST_PARTY_OWNED',()=>act('exchange',cake));code('GHOST_PARTY_TICKET',()=>act('exchange','61020008'));
  code('GHOST_PARTY_DAYS',()=>act('hat','10267'));tick(day*2);act('give',p);
  assert.equal(farm().produce[p],0);assert.equal(view().days,2);
  tick(day*6);act('give',g);assert.equal(view().days,3);
  const beforeHat=a.profile(),hat=req('hat','10267');
  const reward=submit(hat);assert.equal(reward.receipt.name,'女巫帽');
  assert.equal(submit(hat).replayed,true);assert.equal(view().tickets,2);
  assert.deepEqual(a.profile().inventory.caps.at(-1),['10267','女巫帽',0,'Infinity','festival-v1']);
  assert.deepEqual(a.profile().outfit,beforeHat.outfit);
  code('GHOST_PARTY_OWNED',()=>act('hat','10267'));
  tick(day);act();assert.equal(view().done,true);tick(day);
  code('GHOST_PARTY_DONE',()=>act());
  for(const {id} of view().gear.slice(1))act('exchange',id);
  assert.equal(view().tickets,0);assert.ok(view().gear.every(r=>r.owned));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM kunta_items WHERE acquired_receipt_id LIKE 'ghost-party:%'").get().n,4);
  a.visit('midao');const beforeEquip=store.getKunta(a.account).kunta;
  assert.equal(beforeEquip.revision,5);
  const riceCake=beforeEquip.bag.find(item=>item.name==='吃剩的年糕');
  assert.equal(riceCake.equippedSlot,null);
  const worn=store.kuntaAction(a.account,{action:'equip',expectedRevision:5,requestId:randomUUID(),slot:0,instanceId:riceCake.instanceId}).kunta;
  assert.equal(worn.bag.find(item=>item.name==='吃剩的年糕').equippedSlot,0);
  assert.equal(store.partyProduce,undefined);assert.equal(store.grantPartyRelic,undefined);
});
test('新旧背包去重，够换奖励以后不再消耗农场收成；装备写入和券在同一事务',t=>{
  const {seed,act,a,db,enroll,view,tick,code}=setup(t);seed();enroll();
  db.prepare('INSERT INTO kunta_items VALUES(?,?,?,?)').run(a.account,randomUUID(),'relic:'+cake,'handmade');
  assert.equal(view().gear[0].owned,true);act();code('GHOST_PARTY_OWNED',()=>act('exchange',cake));
  db.exec("CREATE TRIGGER test_stop BEFORE INSERT ON ghost_party_receipts BEGIN SELECT RAISE(ABORT,'stop-commit'); END");
  assert.throws(()=>act('exchange','61020032'),/stop-commit/);assert.equal(view().tickets,1);
  assert.equal(view().gear[2].owned,false);db.exec('DROP TRIGGER test_stop');
  tick(day);act();tick(day);act();assert.equal(view().done,true);
  tick(day);code('GHOST_PARTY_DONE',()=>act('give',g));
  const hat=act('hat','10267');assert.equal(hat.party.hasHat,true);
});
test('活动 HTTP 校验本人、实时房间、收成变化、换日、票据重放与掉线',async t=>{
  const x=setup(t),{a,actors,req,seed,farm,tick}=x,b=x.player('玉米南瓜','4');
  const call=await activityApi(t,x),give=(body,user=a)=>call(user,'ghost-party/action',body);
  assert.equal((await call(null,'ghost-party')).status,401);
  seed();const view=await call(a,'ghost-party');assert.equal(view.status,200);
  const body=req();assert.equal(view.party.ticket,body.ticket);
  assert.equal((await give({...body,amount:0})).status,400);
  assert.equal((await give({...body,id:'99999999'})).status,400);
  assert.equal((await give(body,b)).code,'GHOST_PARTY_STALE');
  seed(26);assert.equal((await give(body)).code,'GHOST_PARTY_STALE');
  const old=req();tick(day);assert.equal((await give(old)).code,'GHOST_PARTY_STALE');
  const fresh=req();assert.equal((await give(fresh)).party.days,1);
  assert.equal((await give(fresh)).replayed,true);
  assert.equal((await give({...fresh,id:p})).code,'GHOST_PARTY_CONFLICT');
  assert.equal(farm().produce[s],17);a.visit('1');
  assert.equal((await give(fresh)).code,'GHOST_PARTY_ROOM');
  a.visit('4');actors.delete(a.account);assert.equal((await call(a,'ghost-party')).code,'GHOST_PARTY_ROOM');
});

test('背包和派对交接：取消、超时重试不重扣、确认换装、离场旧按钮失效',async t=>{
  const {a,seed,submit,store,enroll,tick,act}=setup(t);seed();enroll();
  const ui=counter('ghost-party','nongshe','',{},a.profile());
  const reply=()=>ui.reply(store.getGhostParty(a.account,a.context));
  await reply();const old=ui.btn('交草莓');
  old.click();ui.btn('再想想').click();old.click();assert.equal(ui.requests.length,1);
  ui.btn('交草莓').click();ui.btn('确定').click();
  const give=ui.requests.at(-1).body;submit(give);ui.pending.shift().reject(new Error('断线'));
  await new Promise(done=>setImmediate(done));ui.btn('核对收据').click();
  assert.equal(ui.requests.at(-1).body.requestId,give.requestId);
  await ui.reply(submit(give));assert.match(ui.byId('hint').textContent,/已交 9/);
  ui.btn('兑换吃剩的年糕').click();ui.btn('确定').click();await ui.reply(submit(ui.requests.at(-1).body));
  assert.equal(ui.adopted.length,0);assert.ok(ui.btn('已拥有吃剩的年糕').disabled);
  tick(day);act();tick(day*2);act();ui.btn('刷新').click();await reply();
  ui.btn('领女巫帽').click();ui.btn('确定').click();await ui.reply(submit(ui.requests.at(-1).body));
  assert.equal(ui.adopted.length,1);assert.equal(ui.adopted[0].inventory.caps.at(-1)[0],'10267');
  assert.ok(ui.btn('已领女巫帽').disabled);
  const count=ui.requests.length;ui.owner.scene='4';ui.btn('刷新').click();assert.equal(ui.requests.length,count);
});
