import {test} from 'node:test';
import assert from 'node:assert/strict';
import {drivers} from './helpers/garage-event.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import client from './helpers/garage-client-harness.cjs';
import {createStore} from '../server/store.mjs';
import {meetHat} from '../server/garage-hero-meet.mjs';
import {equipmentUntil} from '../server/equipment-expiry.mjs';

const start=Date.parse('2012-08-23T00:00:00+08:00'),hour=3600000,day=24*hour;
const dawn=start+6*hour,finish=start+14*day,end=finish+7*day;
const book=p=>p.read().heroMeet;
function claim(p){
  const {server,start,overall:{personal:{rank,points}}}=book(p);
  return {action:'claimMeetHat',start,rankServer:server,rank,points,hat:rank<=10?'10261':'10260',confirmed:true};
}
const snapshot=db=>JSON.stringify(['users','garage_state','garage_evening_gifts','garage_hero_hats','garage_meet_hats']
  .map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()));

test('总榜车手 · 102 位车手实际结算，前十金帽、十一至百名蓝帽、百名后无帽',t=>{
  for(const rank of [null,0,-1,1.2,'1',NaN,101])assert.equal(meetHat(rank),null);
  const {a,b,run,friends,add,tick,now,db}=drivers(t,dawn);
  const racers=[a,b],name=i=>'车手'+String.fromCharCode(65+Math.floor(i/26),65+i%26);
  for(let i=0;i<51;i++){
    if(i){
      const x=add(name(i*2)),y=add(name(i*2+1));
      friends(x,y);racers.push(x,y);
    }
    run(1,true,racers[2*i],racers[2*i+1]);
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM garage_pk_completions').get().n,102);
  tick(finish-now());
  const chosen=[0,1,8,9,10,11,98,99,100,101].map(index=>racers[index]);
  const at=new Map(chosen.map(p=>[book(p).overall.personal.rank,p]));
  assert.equal(at.size,10);
  for(const rank of [1,10,11,100,101,102]){
    const p=at.get(rank),q=claim(p),row=book(p);
    assert.equal(row.overall.rows.length,10);assert.equal(row.overall.personal.points,2);
    assert.equal(row.daily.personal.rank,null);assert.equal(row.status,'closed');
    if(rank>100){
      assert.equal(row.finale.status,'locked');
      assert.throws(()=>p.act(q),{code:'GARAGE_MEET_CHANGED'});continue;
    }
    const id=rank<=10?'10261':'10260',wrong=id==='10261'?'10260':'10261';
    assert.equal(row.finale.id,id);assert.equal(row.finale.status,'ready');
    assert.throws(()=>p.act({...q,hat:wrong}),{code:'GARAGE_MEET_CHANGED'});
    const res=p.act(q);
    assert.equal(res.replayed,false);assert.equal(res.meetHat.id,id);assert.equal(res.meetHat.rank,rank);
    assert.equal(res.heroMeet.finale.status,'claimed');assert.equal(res.heroMeet.finale.inBag,true);
    assert.deepEqual(res.heroMeet.finale.receipt,res.meetHat);
    assert.throws(()=>p.act({...q,hat:wrong}),{code:'GARAGE_MEET_TAKEN'});
    assert.equal(p.act(q).replayed,true);
    assert.equal(p.profile().inventory.caps.filter(r=>r[4]==='garage-hero-v1').length,1);
  }
  assert.equal(db.prepare('SELECT count(*) AS n FROM garage_meet_hats').get().n,4);
  assert.equal(db.prepare('SELECT count(*) AS n FROM garage_hero_hats').get().n,0);
});

test('总榜车手 · 9 月 6 日开放、12 日截止，最后一场未结不能抢领，旧回执过期只读',t=>{
  const {a,b,run,race,go,tick,now,store,db}=drivers(t,finish-day+6*hour);
  run(1,true);const last=race(1,true);
  assert.ok(last.readyAt<finish-6*hour);assert.equal(book(b).finale,undefined);
  tick(finish-now()-1);assert.throws(()=>b.act(claim(b)),{code:'GARAGE_MEET_TIME'});
  tick(1);assert.equal(book(b).finale.status,'settling');
  assert.throws(()=>b.act(claim(b)),{code:'GARAGE_MEET_WAIT'});
  store.sweepGaragePk();go(a);assert.equal(book(b).overall.personal.points,4);
  const first=claim(b);assert.equal(b.act(first).meetHat.time,finish);
  tick(end-now()-1);
  const q=claim(a);assert.equal(book(a).finale.status,'ready');
  const c=book(b).finale.receipt;tick(1);
  assert.equal(book(a),undefined);assert.equal(store.getGarage(a.account).garage.meetEvent,undefined);
  assert.throws(()=>a.act(q),{code:'GARAGE_MEET_TIME'});
  const before=snapshot(db),read=b.act(first);assert.equal(read.replayed,true);assert.deepEqual(read.meetHat,c);
  assert.equal(snapshot(db),before);
  tick(Date.parse('2013-09-06T00:00:00+08:00')-now());
  assert.equal(book(b).finale.status,'empty');assert.equal(book(b).overall.personal.points,0);
});

test('总榜车手 · HTTP 本人本服确认，一届跨站限一顶，换装重开、按北京时间三个月到期',async t=>{
  const g=drivers(t,dawn),{a,b,run,go,pause,store,db,filename,now,tick,actors}=g;
  run(1,true);run(20,true);tick(finish-now()+123);
  Object.assign(a.context,store.createSession(a.account));go(a,20);
  const req=await activityApi(t,g),post=body=>req(a,'garage/action',body),q=claim(a);
  const before=a.profile();
  for(const extra of [{account:b.account},{expires:1234},{time:now()},{server:20},{top:10},{name:'奖品'}])
    assert.equal((await post({...q,...extra})).code,'GARAGE_FIELDS');
  for(const change of [{hat:10261},{hat:'10258'},{confirmed:false},{start:0},{rank:1.5},{points:'2'}])
    assert.equal((await post({...q,...change})).code,'GARAGE_MEET_INPUT');
  for(const change of [{hat:'10260'},{points:42},{rank:300}])
    assert.equal((await post({...q,...change})).code,'GARAGE_MEET_CHANGED');
  assert.equal((await post({...q,start:start+day})).code,'GARAGE_MEET_TIME');
  pause(true);assert.equal((await post(q)).code,'GARAGE_MEET_PAUSE');pause(false);
  go(a,1);assert.equal((await post(q)).code,'GARAGE_MEET_SERVER');
  go(a,20,b);assert.equal((await post(q)).code,'GARAGE_RANK_ROOM');
  go(a,20);const revision=a.profile().revision;
  const results=await Promise.all([post(q),post(q)]);
  assert.deepEqual(results.map(r=>r.status),[200,200]);assert.equal(results.filter(r=>r.replayed).length,1);
  const expiry=equipmentUntil(now(),3),after=a.profile();
  assert.equal(expiry,Date.parse('2012-12-06T00:00:00.123+08:00'));
  assert.equal(after.revision,revision+1);assert.equal(after.coins,before.coins);
  assert.deepEqual(after.outfit,before.outfit);
  assert.deepEqual(after.inventory.caps.at(-1),['10261','金牌赛车帽',0,expiry,'garage-hero-v1']);
  assert.equal(book(b).finale.status,'ready');
  go(a,1);assert.deepEqual(book(a).finale,{status:'elsewhere'});
  assert.equal((await post(claim(a))).code,'GARAGE_MEET_TAKEN');
  go(a,20);const saved=snapshot(db);
  const other=createStore({filename,now,getLiveActor:id=>actors.get(id)});
  try{
    const replay=other.garageAction(a.account,q,a.context);
    assert.equal(replay.replayed,true);assert.deepEqual(replay.meetHat,results[0].meetHat);assert.equal(snapshot(db),saved);
  }finally{other.close();}
  const wear=()=>store.updateProfile(a.account,{outfit:{hat:'10261'}});
  wear();tick(expiry-now()-1);assert.equal(a.profile().outfit.hat,'10261');
  tick(1);assert.equal(a.profile().outfit.hat,'default');assert.deepEqual(a.profile().inventory.caps,before.inventory.caps);
  assert.throws(wear,{code:'ITEM_NOT_OWNED'});
});

test('总榜车手 · 原有同款不叠加、不缩短、不动永久帽，写盘失败后仍可领',t=>{
  const {a,b,db,run,tick,now}=drivers(t,dawn);
  run(1,true);tick(finish-now());
  const put=db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?");
  const old=['10261','永久赛车帽',0,42];put.run(JSON.stringify([old]),a.account);
  assert.equal(book(a).finale.status,'owned');assert.throws(()=>a.act(claim(a)),{code:'GARAGE_HERO_OWNED'});
  assert.deepEqual(a.profile().inventory.caps,[old]);
  const expiry=equipmentUntil(now(),3);
  for(const [p,date] of [[a,now()+hour],[b,expiry+day]]){
    const prev=['10261','金牌赛车帽',0,date,'garage-hero-v1'];put.run(JSON.stringify([prev]),p.account);
    assert.equal(book(p).finale.status,'renew');
    const before=snapshot(db);
    db.exec("CREATE TRIGGER fail_hat BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'save failed');END");
    assert.throws(()=>p.act(claim(p)),/save failed/);assert.equal(snapshot(db),before);
    db.exec('DROP TRIGGER fail_hat');
    const r=p.act(claim(p));assert.equal(r.meetHat.expires,Math.max(date,expiry));
    assert.equal(p.profile().inventory.caps.length,1);
  }
});

test('总榜车手 · 查看、取消不发奖，掉线核对原单、不采纳错帽，穿戴仍需到背包操作',async t=>{
  const g=drivers(t,dawn),{a,run,store,now,tick}=g;
  run(1,true);tick(finish-now());
  const linked=[],ui=client.createGarageHarness({profile:a.profile(),now,advance:tick,
    request(url,options){
      if(url==='/api/garage/ranks')return a.read();
      if(url!=='/api/garage/action')return store.getGarage(a.account);
      const result=a.act(options.body);
      if(!result.replayed)result.meetHat.id='10260';
      return result;
    }});
  ui.context.BoxScenes={current:'garage'};
  ui.context.BoxGame={handbookAction:name=>linked.push(name)};
  ui.context.BoxInventory={locateHat:ids=>linked.push(...ids)};
  const writes=()=>ui.requests.filter(r=>r.options.method==='POST');
  ui.api.open();await client.settle();ui.api.close();
  ui.get('.garage-floor-meet').click();await client.settle();
  assert.equal(ui.get('.garage-meet-hats').children.length,2);
  assert.equal(ui.get('.garage-meet-hats').children[0].dataset.mine,'true');
  ui.button('领取赛车帽').click();const stale=ui.button('确认领取');
  ui.button('取消').click();stale.click();await client.settle();
  assert.equal(writes().length,0);
  const q=claim(a);ui.button('领取赛车帽').click();
  const active=ui.button('确认领取');active.click();active.click();await client.settle();
  assert.equal(writes().length,1);assert.deepEqual({...writes()[0].options.body},q);
  assert.match(ui.get('.garage-growth-status').textContent,/不符/);
  assert.match(ui.get('.garage-rank-note').textContent,/同一笔/);
  assert.equal(ui.button('去背包查看'),undefined);assert.equal(ui.profile.inventory.caps.length,0);
  ui.button('确认领取').click();await client.settle();
  assert.deepEqual({...writes()[1].options.body},q);assert.equal(ui.profile.inventory.caps.length,1);
  assert.match(ui.get('.garage-rank-note').textContent,/金牌赛车帽已领取/);
  assert.equal(ui.button('领取赛车帽'),undefined);
  ui.button('去背包查看').click();await client.settle();
  assert.deepEqual(linked,['inventory','10261']);assert.equal(ui.api.mode,'');assert.equal(a.profile().outfit.hat,'default');
});

test('总榜车手 · 截止时撤下已打开的领取确认，不跨年度提交',async t=>{
  const {a,run,store,now,tick}=drivers(t,dawn);run(1,true);tick(end-1000-now());
  const ui=client.createGarageHarness({profile:a.profile(),now,advance:tick,
    request:url=>url==='/api/garage/ranks'?a.read():store.getGarage(a.account)});
  ui.context.BoxScenes={current:'garage'};
  ui.api.open();await client.settle();ui.api.close();
  ui.get('.garage-floor-meet').click();await client.settle();
  ui.button('领取赛车帽').click();const stale=ui.button('确认领取');
  ui.advance(1000);await client.settle();stale.click();await client.settle();
  assert.equal(ui.get('.garage-floor-meet'),null);assert.equal(ui.get('.garage-meet-board'),null);
  assert.equal(ui.requests.filter(r=>r.options.method==='POST').length,0);
});
