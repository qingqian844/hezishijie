import test from 'node:test';
import assert from 'node:assert/strict';
import {kuntaFixture} from './helpers/kunta-fixture.mjs';

function setup(t){
 const f=kuntaFixture(t);
 function enter(name){
  const id=f.user(name);f.enroll(id);f.scene(id,'meditationRoom');return id;
 }
 const a=enter('青竹'),b=enter('红梅'),c=enter('湖心');
 function fight(target=b,mode='challenge'){
  const {day,venue}=f.world.getSparring(a,{target}).visit;
  return f.act(a,{action:'spar',mode,server:1,day,target,opponent:target,
   expectedRevision:f.revision(a),opponentRevision:venue.kunta.revision});
 }
 const post=(r,hits)=>({action:'sparCollect',requestId:f.id(),battleId:r.sparring.id,server:1,hits});
 function saved(id=a){
  const {kunta:k}=f.world.getKunta(id);
  return [f.world.getProfile(id).coins,k.secretOrders,k.totalXp,k.revision,f.world.getSparring(id).visit.history.length];
 }
 const records=id=>f.world.getKuntaRecords(id).records;
 return {a,b,c,f,fight,post,saved,records};
}

test('道场拾取 · 攻击与反击各一次，战后按实发汇总，本人断线复查不再发放',t=>{
 const {a,b,f,fight,post,saved,records}=setup(t);
 const before=saved(b),r=fight(),{rounds,drops,id}=r.sparring;
 assert.equal(drops.length,rounds.reduce((n,row)=>n+1+Number(!!row.reply),0));
 assert.deepEqual(drops.slice(0,2),['coin','order']);
 const [coins,orders,xp,revision,played]=saved(),body=post(r,[1,2,drops.length]);
 f.advance(drops.length*1200+5000);f.reopen();
 const result=f.act(a,body),extra=drops.at(-1)==='coin'?1:0;
 assert.deepEqual(result.pickup,{hits:body.hits,battleId:id,server:1,worldCoins:1+extra,ordersAdded:2-extra});
 const paid=[coins+1+extra,orders+2-extra,xp,revision+1,played];
 assert.deepEqual(saved(),paid);assert.deepEqual(saved(b),before);
 const mine=records(a);
 assert.equal(mine.total,1);
 assert.equal(mine.rows[0].rewards.orders,r.growth.ordersAdded+2-extra);
 assert.equal(mine.rows[0].rewards.coins,r.growth.worldCoins+1+extra);
 assert.ok(Object.values(records(b).rows[0].rewards).every(n=>n===0));
 f.advance(86400000);f.reopen();
 const repeat=f.act(a,body);
 assert.equal(repeat.replayed,true);assert.deepEqual(repeat.pickup,result.pickup);
 assert.deepEqual(saved(),[...paid.slice(0,-1),0]);
 assert.equal(repeat.profile.coins,paid[0]);assert.equal(repeat.kunta.secretOrders,paid[1]);
 assert.deepEqual(records(a),mine);
});

test('道场拾取 · 跳过时已拾的保留，空手也封账，再点、同键改序与另起请求均不补发',t=>{
 const {a,c,f,fight,post,saved}=setup(t);
 const r=fight(),first=post(r,[]),start=saved();
 const none=f.act(a,first);
 assert.equal(none.pickup.worldCoins+none.pickup.ordersAdded,0);
 assert.deepEqual(saved(),start);f.advance(5000);
 assert.throws(()=>f.act(a,{...first,hits:[1]}),{code:'KUNTA_REQUEST_CONFLICT'});
 assert.throws(()=>f.act(a,post(r,[1])),{code:'KUNTA_VISIT_DROPS_TAKEN'});
 const s=fight(c);f.advance(750);
 const b=post(s,[1]),before=saved();const one=f.act(a,b);
 assert.equal(one.profile.coins,before[0]+1);assert.equal(one.pickup.ordersAdded,0);
 assert.throws(()=>f.act(a,post(s,[2])),{code:'KUNTA_VISIT_DROPS_TAKEN'});
 assert.equal(f.act(a,first).replayed,true);assert.deepEqual(saved(),[before[0]+1,...before.slice(1)]);
});

test('道场拾取 · 服务端校验所属场次、站台、地点、时间、序号和字段，双方屏蔽后不收取',t=>{
 const {a,b,c,f,fight,post,saved}=setup(t);
 const r=fight(),body=post(r,[1,2]),before=saved();
 const refuse=(data,code='KUNTA_VISIT_FIELDS',id=a)=>assert.throws(()=>f.act(id,data),{code});
 refuse(body,'KUNTA_VISIT_DROPS_EARLY');
 for(const hits of [[0],[-1],[1.1],[false],['1'],[2,1],[2,2],null,[241],[r.sparring.drops.length+1]])refuse({...body,hits});
 refuse({...body,orders:2},'KUNTA_FIELDS');refuse({...body,worldCoins:100},'KUNTA_FIELDS');
 refuse({...body,server:2},'KUNTA_VISIT_CHANGED');refuse({...body,server:0});
 f.advance(1000);
 refuse(body,'KUNTA_VISIT_DROPS_CLOSED',b);refuse({...body,battleId:f.id()},'KUNTA_VISIT_DROPS_CLOSED');
 f.scene(a,'midao');refuse(body,'KUNTA_VISIT_SCENE');f.scene(a,'meditationRoom');
 f.world.blockFriend(b,a);refuse(body,'KUNTA_VISIT_CHANGED');assert.deepEqual(saved(),before);
 const other=fight(c);f.advance(300000);refuse(post(other,[1]),'KUNTA_VISIT_DROPS_CLOSED');
});

test('道场拾取 · 新场覆盖同毫秒旧场，收徒与旧存档没有额外掉落',t=>{
 const {a,c,f,fight,post,saved}=setup(t);
 const r=fight(),title=fight(c,'recruit');
 assert.equal(title.sparring.drops,undefined);
 const unchanged=saved();
 f.advance(900);
 for(const s of [r,title])assert.throws(()=>f.act(a,post(s,[1])),{code:'KUNTA_VISIT_DROPS_CLOSED'});
 assert.deepEqual(saved(),unchanged);
 const last=fight(c);
 f.db.prepare("UPDATE kunta_events SET payload=json_remove(payload,'$.drops') WHERE source_kind='sparring'").run();
 f.advance(5000);
 assert.throws(()=>f.act(a,post(last,[1])),{code:'KUNTA_VISIT_DROPS_CLOSED'});
});

test('道场拾取 · 最后一步写入出错则盒币、密令和凭证一并回滚，可重试',t=>{
 const {a,f,fight,post,saved,records}=setup(t),r=fight(),body=post(r,[1,2]);
 f.advance(1000);
 const before=saved(),old=records(a);
 f.db.exec("CREATE TRIGGER drop_fail BEFORE INSERT ON kunta_actions BEGIN SELECT RAISE(ABORT,'pickup-test'); END");
 assert.throws(()=>f.act(a,body),/pickup-test/);assert.deepEqual(saved(),before);assert.deepEqual(records(a),old);
 f.db.exec('DROP TRIGGER drop_fail');
 const paid=f.act(a,body);assert.equal(paid.replayed,false);
 assert.equal(paid.kunta.secretOrders,before[1]+1);assert.equal(paid.profile.coins,before[0]+1);
});

test('限时密令 · 开战决定拾取单价，跨界重进保持原价，只翻地上的密令',t=>{
 for(const [date,factor] of [
  ['2012-07-25T13:00:00',1],['2012-07-26T12:59:59.999',1],['2012-07-26T13:00:00',2],
  ['2012-08-10T15:59:59.999',2],['2012-08-10T16:00:00',1],
  ['2012-08-15T15:59:59.999',2],['2012-08-16T13:00:00',1]
 ]){
  const {a,b,f,fight,post,saved,records}=setup(t);f.advance(Date.parse(date+'+08:00')-f.now());
  const before=saved(b),r=fight(),{drops,ordersEnd}=r.sparring;
  assert.equal(!!ordersEnd,factor===2,date);assert.equal(r.growth.ordersAdded,r.sparring.outcome==='won'?10:3);
  const hits=drops.map((d,i)=>d==='order'||i===0?i+1:null).filter(Boolean);
  const body=post(r,hits),extra=(hits.length-1)*factor;
  assert.ok(extra>0);f.advance(45000);f.reopen();
  const balance=saved(),res=f.act(a,body);
  assert.equal(res.pickup.orderFactor,factor===2?2:undefined);
  assert.equal(res.pickup.ordersAdded,extra);assert.equal(res.pickup.worldCoins,1);
  assert.equal(saved()[0]-balance[0],1);assert.equal(saved()[1]-balance[1],extra);
  assert.equal(saved()[2],balance[2]);assert.deepEqual(saved(b),before);
  assert.equal(records(a).rows[0].rewards.orders,r.growth.ordersAdded+extra);
  assert.equal(records(a).rows[0].rewards.xp,r.growth.xpAdded);
  const paid=saved();assert.equal(f.act(a,body).replayed,true);assert.deepEqual(saved(),paid);
 }
});

test('限时密令 · 空拾、只拿盒币、旧战局、时间异常与收徒不额外增加密令',t=>{
 for(const mode of ['none','coins','old','bad','recruit']){
  const {a,b,f,fight,post,saved}=setup(t);f.advance(Date.parse('2012-08-11T14:00:00+08:00')-f.now());
  const r=fight(b,mode==='recruit'?'recruit':'challenge');
  const before=saved(),hits=mode==='none'?[]:mode==='coins'?[1]:[2],req=post(r,hits);
  f.advance(5000);
  if(mode==='recruit'){
   assert.equal(r.sparring.ordersEnd,undefined);assert.equal(r.sparring.drops,undefined);
   assert.throws(()=>f.act(a,req),{code:'KUNTA_VISIT_DROPS_CLOSED'});assert.deepEqual(saved(),before);
   continue;
  }
  assert.throws(()=>f.act(a,{...req,orderFactor:6}));assert.deepEqual(saved(),before);
  if(mode==='old')f.db.prepare("UPDATE kunta_events SET payload=json_remove(payload,'$.ordersEnd') WHERE source_kind='sparring' AND account=?").run(a);
  if(mode==='bad'){
   f.db.prepare("UPDATE kunta_events SET payload=json_set(payload,'$.ordersEnd',?) WHERE source_kind='sparring' AND account=?").run(r.sparring.summer.end,a);
   assert.throws(()=>f.act(a,req),{code:'KUNTA_VISIT_DROPS_CLOSED'});assert.deepEqual(saved(),before);
   continue;
  }
  const {pickup:p}=f.act(a,req);assert.equal(p.ordersAdded,mode==='old'?1:0);
  assert.equal(saved()[1],before[1]+p.ordersAdded);assert.equal(p.worldCoins,mode==='coins'?1:0);
 }
});
