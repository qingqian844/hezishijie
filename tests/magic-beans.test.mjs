import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const dayMs=86400000,step=600000,start=Date.parse('2012-09-06T00:00:00+08:00'),end=start+7*dayMs;
const pool=[
  {kind:'seed',id:'22000001',name:'棉花种子',quantity:1},
  {kind:'material',id:'71000011',name:'三叶草',quantity:1},
  {kind:'spirit',id:'20001',name:'宠物糖果·甜橙',quantity:1}
];

function setup(t,at=start+dayMs,options={}){
  const x=sceneActivity(t,options),{store,now,tick,player,db}=x;
  tick(at-now());
  const p=player('魔力豆芽','4'),a=p.account;
  const read=(who=p)=>store.getMagicBeans(who.account,who.context).magicBeans;
  const order=(box=1,who=p)=>{
    const {day,ticket}=read(who);
    return {action:'open',box,day,ticket,confirmed:true,requestId:randomUUID()};
  };
  const send=(body,who=p)=>store.magicBeansAction(who.account,body,who.context);
  const pulse=(online=true)=>store.recordOnlinePresence(a,online);
  function earn(ms){
    pulse();
    while(ms>0){const gap=Math.min(20000,ms);tick(gap);pulse();ms-=gap;}
  }
  const count=()=>db.prepare('SELECT count(*) n FROM magic_beans_receipts WHERE account=?').get(a).n;
  const snapshot=()=>['users','farms','spirit_state','magic_beans_receipts','online_gift_days','online_gift_claims']
    .map(table=>db.prepare('SELECT * FROM '+table+' WHERE account=? ORDER BY rowid').all(a));
  return {...x,a,p,read,order,send,pulse,earn,count,snapshot};
}

test('魔力豆 · 各场景累计，掉线和超时不补，刷新不能代替连线计时',t=>{
  const {a,p,actors,player,read,tick,earn,order,send,pulse,count,store}=setup(t,start);
  const q=player('另一颗豆','4'),b=order();
  assert.equal(read().day,'2012-09-06');assert.ok(read().active);
  assert.equal(read().localContents,true);assert.equal(read().stepMs,step);
  assert.deepEqual(read().pool,pool);assert.equal(read().latest,null);
  tick(step);
  assert.equal(read().onlineMs,0);assert.throws(()=>send(b),{code:'MAGIC_BEANS_TIME'});
  p.visit('1');earn(210000);assert.throws(()=>send(b),{code:'MAGIC_BEANS_ROOM'});
  pulse(false);actors.delete(a);tick(step);
  assert.throws(()=>read(),{code:'MAGIC_BEANS_ROOM'});
  assert.throws(()=>send(b),{code:'MAGIC_BEANS_ROOM'});
  p.visit('4');assert.equal(read().onlineMs,210000);
  pulse();tick(20001);assert.equal(pulse().addedMs,0);
  earn(389999);tick(1);
  assert.equal(read().onlineMs,step-1);assert.throws(()=>send(b),{code:'MAGIC_BEANS_TIME'});
  assert.equal(count(),0);pulse();assert.equal(read().onlineMs,step);
  assert.deepEqual(read().boxes.map(v=>v.canOpen),[true,false,false,false,false]);
  assert.equal(read(q).onlineMs,0);assert.throws(()=>send(b,q),{code:'MAGIC_BEANS_STALE'});
  const original=store.getOnlineGifts(a).onlineGifts;
  const r=send(b);assert.equal(r.receipt.onlineMs,step);
  assert.deepEqual(store.getOnlineGifts(a).onlineGifts,original);
  assert.equal(read(q).latest,null);
});

test('魔力豆 · 每十分钟点亮一盒，五十分钟全部可选，六十分钟的原在线礼仍独立',t=>{
  const {a,p,read,order,earn,count,send,store}=setup(t);
  const held=Array.from({length:5},(_,i)=>order(i+1));
  for(let n=1;n<=5;n++){
    earn(step-1);assert.throws(()=>send(held[n-1]),{code:'MAGIC_BEANS_TIME'});
    earn(1);
    const {boxes,onlineMs}=read();assert.equal(onlineMs,n*step);assert.equal(boxes.length,5);
    boxes.forEach(({box,requiredMs,ready,canOpen,claimed},i)=>{
      assert.equal(box,i+1);assert.equal(requiredMs,(i+1)*step);assert.equal(ready,box<=n);
      assert.equal(canOpen,ready);assert.equal(claimed,null);
    });
  }
  assert.equal(count(),0);
  const original=store.getOnlineGifts(a).onlineGifts;
  assert.deepEqual(original.tiers.map(g=>g.canClaim),[true,true,false]);
  for(const n of [5,1,4,2,3]){
    const request=held[n-1],result=send(request),{receipt,magicBeans:board}=result;
    assert.equal(result.replayed,false);assert.equal(receipt.action,'open');assert.equal(receipt.box,n);
    assert.equal(receipt.onlineMs,step*5);assert.equal(receipt.at,result.serverTime);
    assert.deepEqual(board.latest,receipt);assert.deepEqual(board.boxes[n-1].claimed,receipt);
    assert.equal(board.boxes[n-1].canOpen,false);assert.equal(board.boxes[n-1].ready,true);
    assert.throws(()=>send(order(n)),{code:'MAGIC_BEANS_TAKEN'});
    const replay=send(request);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,receipt);
  }
  assert.equal(count(),5);assert.equal(p.profile().coins,3000);
  assert.deepEqual(store.getOnlineGifts(a).onlineGifts,original);
  earn(step);assert.equal(read().onlineMs,6*step);assert.ok(read().boxes.every(g=>g.ready&&!g.canOpen));
  assert.equal(store.getOnlineGifts(a).onlineGifts.tiers[2].canClaim,true);
  const {day,requestId}=held[0];
  const online=store.claimOnlineGift(a,{tierId:original.tiers[0].id,day,requestId});
  assert.equal(online.profile.coins,3200);assert.equal(count(),5);
  assert.equal(send(held[0]).profile.coins,3200);assert.equal(read().latest.box,3);
});

test('魔力豆 · 北京时间零点换日，13 日结束，上一期只核单，次年重新累计',t=>{
  const {read,order,earn,send,tick,now,pulse,count}=setup(t,start-1);
  assert.equal(read().active,false);
  assert.throws(()=>send(order()),{code:'MAGIC_BEANS_CLOSED'});
  tick(1);assert.equal(read().active,true);
  tick(end-dayMs-step-100-now());earn(step);
  const first=order();assert.equal(first.day,'2012-09-11');send(first);
  tick(200);pulse();
  assert.equal(read().onlineMs,100);assert.equal(read().day,'2012-09-12');
  assert.ok(read().boxes.every(g=>!g.ready&&!g.claimed));assert.equal(read().latest.day,first.day);
  tick(end-2*step-1-now());earn(2*step);
  const old=order(),second=order(2),paid=send(old);
  assert.equal(paid.magicBeans.active,true);assert.equal(paid.magicBeans.latest.day,old.day);
  tick(1);pulse();
  assert.equal(read().active,false);assert.equal(read().onlineMs,0);
  assert.throws(()=>send(second),{code:'MAGIC_BEANS_STALE'});
  earn(step);assert.throws(()=>send(order()),{code:'MAGIC_BEANS_CLOSED'});
  const replay=send(old);assert.ok(replay.replayed);assert.deepEqual(replay.receipt,paid.receipt);
  assert.equal(replay.magicBeans.day,'2012-09-13');assert.deepEqual(replay.magicBeans.latest,paid.receipt);
  tick(Date.parse('2013-09-06T00:00:00+08:00')-now());
  assert.ok(read().active);assert.equal(read().onlineMs,0);assert.deepEqual(read().latest,paid.receipt);
  earn(step);assert.equal(send(order()).receipt.day,'2013-09-06');assert.equal(count(),3);
});

test('魔力豆 · 站台、房间、访客和会话需一致，重新连回城东后只核对已成交的旧票',t=>{
  const {a,p,actors,store,db,read,order,send,earn,count}=setup(t);
  earn(2*step);
  const pending=order(),actor=actors.get(a);
  for(const change of [{owner:a},{teamId:7},{scene:'1'},{server:8}]){
    actors.set(a,{...actor,...change});
    assert.throws(()=>read(),{code:'MAGIC_BEANS_ROOM'});
    assert.throws(()=>send(pending),{code:'MAGIC_BEANS_ROOM'});
  }
  actors.set(a,actor);
  const own=p.profile();
  for(const visit of [{visitOwner:'7519999'},{visitTeamId:7}]){
    db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify({...own,...visit}),a);
    assert.throws(()=>send(pending),{code:'MAGIC_BEANS_ROOM'});
  }
  db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(own),a);
  p.visit('4',8);assert.throws(()=>send(pending),{code:'MAGIC_BEANS_STALE'});
  const paid=order(),second=order(2),r=send(paid);
  const fresh=store.createSession(a);
  actors.get(a).sessionId=fresh.sessionId;
  assert.throws(()=>send(paid),{code:'MAGIC_BEANS_ROOM'});
  const resume=body=>store.magicBeansAction(a,body,fresh);
  assert.throws(()=>resume(second),{code:'MAGIC_BEANS_STALE'});
  assert.deepEqual(resume(paid).receipt,r.receipt);
  for(const change of [{box:2},{day:'2012-09-06'},{ticket:pending.ticket}])
    assert.throws(()=>resume({...paid,...change}),{code:'MAGIC_BEANS_CONFLICT'});
  const current=store.getMagicBeans(a,fresh).magicBeans;
  assert.equal(current.boxes[1].canOpen,true);assert.notEqual(current.ticket,second.ticket);
  assert.equal(resume({...second,ticket:current.ticket}).replayed,false);assert.equal(count(),2);
});

test('魔力豆 · API 只接受确认开盒，双击与并行只发一件，暂停期间保留查单',async t=>{
  let paused=false;
  const x=setup(t,start,{isDeploymentDraining:()=>paused}),{p,order,earn,count}=x;
  const call=await activityApi(t,x),write=b=>call(p,'magic-beans/action',b);
  const req=order();
  assert.equal((await call(null,'magic-beans')).status,401);
  assert.equal((await call(null,'magic-beans/action',req)).status,401);
  assert.equal((await call(p,'magic-beans/action',req,'https://example.invalid')).status,403);
  assert.equal((await call(p,'magic-beans?day=2012-09-06')).status,400);
  assert.equal((await call(p,'magic-beans')).magicBeans.ticket,req.ticket);
  for(const extra of [{action:'claim'},{confirmed:false},{box:0},{box:6},{box:'1'},{box:1.5},{day:0},
    {requestId:'x'},{ticket:'x'},{account:p.account},{onlineMs:step},{quantity:2},{reward:pool[0]},{server:1}])
    assert.equal((await write({...req,...extra})).status,400);
  assert.equal((await write(req)).code,'MAGIC_BEANS_TIME');
  earn(2*step);paused=true;assert.equal((await write(req)).status,503);
  assert.equal(count(),0);paused=false;
  const choices=[req,order()],result=await Promise.all(choices.map(write));
  assert.deepEqual(result.map(r=>r.status).sort(),[200,409]);
  assert.equal(result.find(r=>r.status===409).code,'MAGIC_BEANS_TAKEN');
  const second=order(2),twins=await Promise.all([write(second),write(second)]);
  assert.deepEqual(twins.map(r=>r.replayed).sort(),[false,true]);
  assert.deepEqual(twins[0].receipt,twins[1].receipt);assert.equal(count(),2);
  paused=true;
  const winner=result.findIndex(r=>r.status===200),again=await write(choices[winner]);
  assert.ok(again.replayed);assert.deepEqual(again.receipt,result[winner].receipt);
  assert.equal(again.magicBeans.latest.box,2);assert.equal(count(),2);
});

test('魔力豆 · 三类库存都能实际使用，开盒不交日光石或月光石，使用后核单不补发',t=>{
  const {a,p,db,store,earn,send,order,read}=setup(t);
  const stones=[['日光石','12151',3],['月光石','12152',3]];
  const save=profile=>db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(profile),a);
  const initial=p.profile();
  initial.inventory.items.push(...stones);
  initial.inventory.spirits.push({id:'dropBaby',level:1,hp:1});
  save(initial);
  earn(5*step);
  const requests=[1,2,3,4,5].map(n=>order(n));
  // 锁定测试盒号 7512407 在 2012-09-07 的抽取样本，不表示其他盒号或日期的顺序。
  assert.equal(a,'7512407');
  assert.deepEqual(requests.map(b=>send(b).receipt.reward),[pool[2],pool[2],pool[0],pool[1],pool[1]]);
  assert.deepEqual(p.profile().inventory.items,[...stones,['三叶草','71000011',3],['三叶草','71000011',3]]);
  assert.equal(store.getCraft(a).craft.materials['71000011'],2);
  const extra=p.profile();
  for(let i=0;i<3;i++)extra.inventory.items.push(['幼毛虫','71000014',3],['丫丫棍','71000017',3]);
  extra.inventory.items.push(['三叶草','71000011',3]);save(extra);
  const made=store.craftItem(a,{recipeId:'10277',requestId:randomUUID()});
  assert.equal(made.item.id,'10277');assert.equal(made.craft.materials['71000011'],0);
  assert.deepEqual(p.profile().inventory.items,stones);
  p.visit('farm');assert.equal(store.getFarm(a).farm.seeds['22000001'],1);
  const planted=store.farmAction(a,{action:'sow',cropId:'22000001',plot:0});
  assert.equal(planted.farm.plots[0].cropId,'22000001');
  p.visit('spiritRoom');
  const spirits=store.getSpirits(a).spirits;
  assert.equal(spirits.medicines.find(m=>m.id==='20001').count,2);
  const {location,instanceId}=spirits.owned[0];
  if(location!=='bag')store.spiritAction(a,{action:'carry',instanceId},p.context);
  const used=store.spiritAction(a,{action:'useMedicine',instanceId,
    medicineId:'20001',expectedRevision:p.profile().revision},p.context);
  assert.equal(used.medicineUsed.remaining,1);assert.equal(used.medicineUsed.hp,15);
  p.visit('4');for(const b of requests)assert.ok(send(b).replayed);
  assert.equal(read().latest.box,5);assert.equal(store.getFarm(a).farm.seeds['22000001'],0);
  assert.equal(store.getCraft(a).craft.materials['71000011'],0);
  assert.equal(store.getSpirits(a).spirits.medicines.find(m=>m.id==='20001').count,1);
});

test('魔力豆 · 种子仓、材料背包和精灵库存分别检查，整理后可重试同盒',t=>{
  const {a,db,store,read,order,send,earn,count,snapshot}=setup(t);
  earn(4*step);send(order(1));store.getFarm(a);
  const change=(table,field,value)=>db.prepare('UPDATE '+table+' SET data=json_set(data,?,json(?)) WHERE account=?')
    .run(field,JSON.stringify(value),a);
  const bag=rows=>db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.items',json(?)) WHERE account=?")
    .run(JSON.stringify(rows),a);
  const candy=n=>change('spirit_state','$.medicines."20001"',n),seeds=n=>change('farms','$.seeds."22000001"',n);
  candy(Number.MAX_SAFE_INTEGER);seeds(9999);bag(Array(10000).fill(['三叶草','71000011',3]));
  const requests=[2,3,4].map(n=>order(n)),before=snapshot();
  for(const b of requests){
    assert.throws(()=>send(b),{code:'MAGIC_BEANS_FULL'});
    assert.throws(()=>send({...b,requestId:randomUUID()}),{code:'MAGIC_BEANS_FULL'});
    assert.ok(read().boxes[b.box-1].canOpen);
  }
  assert.equal(count(),1);assert.deepEqual(snapshot(),before);
  candy(1);assert.deepEqual(send(requests[0]).receipt.reward,pool[2]);
  seeds(9998);assert.deepEqual(send(requests[1]).receipt.reward,pool[0]);
  assert.equal(store.getFarm(a).farm.seeds['22000001'],9999);
  bag([]);assert.deepEqual(send(requests[2]).receipt.reward,pool[1]);assert.equal(count(),4);
});

test('魔力豆 · 回单写入失败时三个库存与领取资格一起回滚',t=>{
  const {db,read,order,send,earn,count,snapshot}=setup(t);
  earn(4*step);
  const requests=[1,3,4].map(n=>order(n)),before=snapshot();
  db.exec("CREATE TRIGGER stop_beans AFTER INSERT ON magic_beans_receipts BEGIN SELECT RAISE(ABORT,'模拟回单失败'); END;");
  for(const b of requests){
    assert.throws(()=>send(b),/模拟回单失败/);
    assert.ok(read().boxes[b.box-1].canOpen);assert.equal(read().latest,null);
    assert.deepEqual(snapshot(),before);
  }
  db.exec('DROP TRIGGER stop_beans');
  assert.deepEqual(requests.map(b=>send(b).receipt.reward),[pool[2],pool[0],pool[1]]);
  assert.equal(count(),3);assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
});
