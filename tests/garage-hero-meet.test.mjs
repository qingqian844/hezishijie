import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createStore} from '../server/store.mjs';
import client from './helpers/garage-client-harness.cjs';
import {drivers} from './helpers/garage-event.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {heroFlowers,heroesSeason,eveningPrize} from '../server/garage-hero-meet.mjs';
import {GARAGE_RULES} from '../server/garage-catalog.mjs';

const start=Date.parse('2012-08-23T00:00:00+08:00'),hour=3600000,day=24*hour;
const dawn=start+6*hour,dusk=start+18*hour,finish=start+14*day,end=finish+7*day;
const meet=p=>p.read().heroMeet;
const claim=p=>{
  const {server,day,daily:{personal:{points,rank}}}=meet(p);
  return {action:'claimEvening',rankServer:server,day,points,rank,confirmed:true};
};
const snapshot=db=>JSON.stringify(['users','garage_state','garage_pk_completions','garage_evening_gifts']
  .map(t=>db.prepare('SELECT * FROM '+t+' ORDER BY rowid').all()));
const train=({a,tick})=>{
  for(let i=0;i<5;i++){
    a.act({action:'buySupply',kind:'wrenches',quantity:15});
    const {trainingId}=a.act({action:'train',instanceId:a.car,mode:'basic'}).training;
    tick(60000);a.act({action:'finishTraining',trainingId});
  }
};

test('赛车英雄会 · 北京时间十四个比赛日、七个领奖日，计花时段按冲线日期判定',()=>{
  assert.equal(heroesSeason(start-1),null);assert.equal(heroesSeason(end),null);
  assert.equal(heroesSeason(Date.parse('2011-08-23T08:00:00Z')),null);
  for(let i=0;i<14;i++){
    const offset=day*i;
    for(const [at,phase] of [[dawn-1,'morning'],[dawn,'race'],[dusk-1,'race'],[dusk,'evening'],[start+day-1,'evening']]){
      const row=heroesSeason(at+offset);
      assert.deepEqual(row,{year:2012,start,finish,end,day:start+offset,opens:dawn+offset,closes:dusk+offset,midnight:start+offset+day,phase});
      const f=heroFlowers(at+offset,{reputationId:'60023',reputation:2});
      assert.deepEqual(f,phase==='race'?{day:row.day,itemId:'60024',amount:2,start}:null);
    }
  }
  for(const time of [finish,end-1])assert.equal(heroesSeason(time).phase,'final');
  for(const t of [NaN,undefined,Infinity])assert.equal(heroesSeason(t),null);
  assert.equal(heroesSeason(Date.parse('2027-09-05T17:59:59+08:00')).phase,'race');
  for(const reputation of [0,4,-1,null,'3'])assert.equal(heroFlowers(dawn,{reputationId:'60023',reputation}),null);
  assert.equal(heroFlowers(dawn,{reputationId:'60024',reputation:2}),null);
});

test('赛车英雄会 · 看冲线时间而非清算时间，平局均记两朵，免费赛和 18 点整冲线不记',t=>{
  const g=drivers(t,dawn-60000),{a,b,run,race,finish,tick,now,go,store}=g;
  const first=race(1,true);
  assert.ok(first.readyAt<dawn);finish(first,dawn-first.readyAt+1);go(a);
  assert.equal(a.pk().history[0].receipt.heroFlowers,undefined);
  run(1,false);assert.equal(meet(a).daily.personal.rank,null);
  const onTime=run(1,true),duration=onTime.readyAt-onTime.acceptedAt;
  const read=p=>meet(p).daily.personal;
  for(const p of [a,b]){
    assert.equal(read(p).points,2);assert.equal(read(p).races,1);
    assert.equal(p.pk().history[0].receipt.heroFlowers.amount,2);
    assert.equal(p.pk().history[0].receipt.flowers,undefined);
    assert.ok(p.pk().history[0].receipt.sunStone);
  }
  assert.equal(store.getGarage(a.account,b.account).garage.meetEvent,undefined);
  tick(dusk-now()-duration-1);const last=race(1,true);assert.equal(last.readyAt,dusk-1);
  tick(dusk-now());assert.equal(meet(b).status,'settling');
  assert.throws(()=>b.act(claim(b)),{code:'GARAGE_MEET_WAIT'});
  store.sweepGaragePk();go(a);assert.equal(read(a).points,4);
  tick(day-duration);const late=run(1,true);assert.equal(late.readyAt,dusk+day);
  assert.equal(a.pk().history[0].receipt.heroFlowers,undefined);
  assert.equal(meet(a).status,'empty');assert.equal(meet(a).overall.personal.points,4);
});

test('赛车英雄会 · 两人分拿三朵与一朵，一人只读自己的库存和历史收据，次日只清日榜',t=>{
  const g=drivers(t,dawn),{a,b,go,run,store,db,now,tick,filename,actors}=g;
  train(g);run(20,true);
  const first=meet(a),other=meet(b);
  assert.deepEqual(first.daily.personal,{rank:1,points:3,races:1});
  assert.deepEqual(other.daily.personal,{rank:2,points:1,races:1});
  assert.equal(first.overall.rows[1].mine,false);
  assert.ok(!JSON.stringify(first).includes(b.account)&&!JSON.stringify(first).includes(b.profile().name));
  assert.equal(a.read().rows.length,0);
  assert.throws(()=>a.act(claim(a)),{code:'GARAGE_MEET_TIME'});
  const body=claim(a);go(a,1);assert.equal(meet(a).overall.personal.points,0);
  go(a,20);tick(dusk-now());assert.equal(meet(a).status,'ready');
  const before=store.getGarage(a.account).garage,got=a.act(body);
  assert.equal(got.replayed,false);assert.deepEqual(got.heroMeet.receipt,got.evening);
  assert.equal(got.heroMeet.status,'claimed');
  for(const k of ['energy','wrenches','xp']){
    assert.equal(got.evening.before[k],before[k]);
    assert.equal(got.garage[k],before[k]+first.prize[k==='xp'?'garageXp':k]);
    assert.equal(got.evening.after[k],got.garage[k]);
  }
  assert.equal(meet(b).receipt,null);
  assert.equal(a.act(body).replayed,true);
  assert.equal(meet(a).daily.personal.points,3);assert.equal(a.read().personal.points,3);
  const missed=claim(b);
  tick(start+day-now());assert.equal(meet(a).receipt,null);
  assert.equal(meet(a).overall.personal.rank,1);assert.equal(meet(a).daily.personal.rank,null);
  assert.throws(()=>b.act(missed),{code:'GARAGE_MEET_TIME'});
  const otherStore=createStore({filename,now,getLiveActor:key=>actors.get(key)}),saved=snapshot(db);
  try{
    const r=otherStore.garageAction(a.account,body,a.context);
    assert.equal(r.replayed,true);assert.deepEqual(r.evening,got.evening);assert.equal(snapshot(db),saved);
  }finally{otherStore.close();}
  tick(6*hour);run(20,true);assert.equal(meet(a).overall.personal.points,6);assert.equal(meet(a).daily.personal.points,3);
});

test('赛车英雄会 · 百名内逐级递减，百名后相同，名次必须为正整数',()=>{
  for(const rank of [null,NaN,0,-1,1.5,'1'])assert.equal(eveningPrize(rank),null);
  assert.deepEqual(eveningPrize(1),{energy:120,wrenches:6,garageXp:15});
  for(let i=1;i<=100;i++){
    const a=eveningPrize(i),b=eveningPrize(i+1);
    assert.ok(a.energy>b.energy&&a.wrenches>=b.wrenches&&a.garageXp>=b.garageXp);
  }
  assert.deepEqual(eveningPrize(101),{energy:20,wrenches:1,garageXp:5});
  assert.deepEqual(eveningPrize(101),eveningPrize(500));
});

test('赛车英雄会 · HTTP 只在本人本服车库按实际名次领取，双击或换服不多领',async t=>{
  const g=drivers(t,dawn),{a,b,run,go,tick,now,pause,db}=g,req=await activityApi(t,g);
  run(1,true);run(20,true);
  const other=claim(a);
  go(a);tick(dusk-now());
  const q=claim(a),post=body=>req(a,'garage/action',body);
  assert.equal((await req(a,'garage/ranks')).heroMeet.status,'ready');
  for(const extra of [{account:b.account},{energy:200},{flowers:1},{time:now()},{reward:1}])
    assert.equal((await post({...q,...extra})).code,'GARAGE_FIELDS');
  for(const change of [{rank:0},{points:'2'},{day:null},{confirmed:false},{confirmed:1}])
    assert.equal((await post({...q,...change})).code,'GARAGE_MEET_INPUT');
  for(const change of [{rank:41},{points:99}])
    assert.equal((await post({...q,...change})).code,'GARAGE_MEET_CHANGED');
  assert.equal((await post({...q,day:start-day})).code,'GARAGE_MEET_TIME');
  assert.equal((await post(other)).code,'GARAGE_MEET_SERVER');
  pause(true);assert.equal((await post(q)).code,'GARAGE_MEET_PAUSE');pause(false);
  go(a,1,b);assert.equal((await post(q)).code,'GARAGE_RANK_ROOM');
  assert.equal((await req(a,'garage/ranks')).code,'GARAGE_RANK_ROOM');
  go(a);
  const result=await Promise.all([post(q),post(q)]);
  assert.deepEqual(result.map(r=>r.status),[200,200]);
  assert.equal(result.filter(r=>r.replayed).length,1);
  assert.deepEqual(result[0].evening,result[1].evening);
  go(a,20);assert.equal(meet(a).status,'elsewhere');assert.equal(meet(a).receipt,null);
  assert.equal((await post(other)).code,'GARAGE_MEET_TAKEN');
  assert.equal(db.prepare('SELECT count(*) AS n FROM garage_evening_gifts').get().n,1);
});

test('赛车英雄会 · 资源封顶按实记花，入账与福利收据共同回滚',t=>{
  const {a,b,run,db,tick,now}=drivers(t,dawn),cap=GARAGE_RULES.maxResource;
  const set=db.prepare("UPDATE garage_state SET data=json_set(data,'$.racingReputation',?,'$.energy',?) WHERE account=?");
  set.run(cap-1,cap,a.account);set.run(cap,40,b.account);run(1,true);
  assert.equal(a.pk().history[0].receipt.heroFlowers.amount,1);
  assert.equal(b.pk().history[0].receipt.heroFlowers,undefined);
  assert.deepEqual(meet(a).daily.personal,{points:1,rank:1,races:1});
  tick(dusk-now());const q=claim(a);
  assert.equal(meet(b).status,'empty');
  const full=snapshot(db);assert.throws(()=>a.act(q),{code:'GARAGE_MEET_LIMIT'});
  assert.equal(snapshot(db),full);
  set.run(cap,40,a.account);const initial=snapshot(db);
  db.exec("CREATE TRIGGER fail_meet BEFORE UPDATE ON garage_state BEGIN SELECT RAISE(ABORT,'fail meet'); END");
  assert.throws(()=>a.act(q),/fail meet/);assert.equal(snapshot(db),initial);
  db.exec('DROP TRIGGER fail_meet');assert.equal(a.act(q).replayed,false);
});

test('赛车英雄会 · 不从旧声望补记，损坏的收据不计花，拉黑互隐且排名保留',t=>{
  const {a,b,run,db,store,friends,add}=drivers(t,dawn);
  const c=add('后发车手');friends(a,c);run(1,true);run(1,true,a,c);
  assert.deepEqual(meet(b).daily.personal,{rank:2,points:2,races:1});
  store.blockFriend(c.account,b.account);
  assert.deepEqual(meet(b).daily.rows[2],{rank:3,hidden:true});
  assert.deepEqual(meet(c).overall.rows[1],{rank:2,hidden:true});
  const saved=db.prepare('SELECT * FROM garage_pk_completions WHERE account=? ORDER BY completed_at').all(a.account);
  const change=db.prepare('UPDATE garage_pk_completions SET detail=? WHERE account=? AND pk_id=?');
  const old=JSON.parse(saved[0].detail);delete old.heroFlowers;
  change.run(JSON.stringify(old),a.account,saved[0].pk_id);
  assert.equal(meet(a).daily.personal.points,2);
  for(const bad of [r=>r.heroFlowers.amount++,r=>r.heroFlowers.day++,r=>r.heroFlowers.itemId='60023',
      r=>r.reward.reputation=1,r=>r.account=b.account,r=>r.fee.wrenches=0,r=>r.completedAt++,
      r=>r.outcome='?',r=>r.sourceKind='solo',r=>r.rulesVersion='legacy']){
    const r=JSON.parse(saved[1].detail);bad(r);change.run(JSON.stringify(r),a.account,saved[1].pk_id);
    assert.equal(meet(a).overall.personal.rank,null);assert.equal(meet(a).daily.personal.points,0);
  }
  assert.equal(store.getGarage(a.account).garage.racingReputation,4);
});

test('赛车英雄会 · 本人车库红花、日榜切换、18 点开放、撤销和失败回读',async t=>{
  const g=drivers(t,dawn),{a,b,store,run,now,tick}=g;
  run(1,true);
  let corrupt=false,mismatch=false;
  const ui=client.createGarageHarness({profile:a.profile(),now,advance:tick,
    request(url,options){
      if(url==='/api/garage/action'){
        const result=a.act(options.body);
        if(mismatch)result.evening.after.energy++;
        return result;
      }
      if(url==='/api/garage/ranks'){
        const result=a.read();
        if(corrupt)result.heroMeet.viewer=b.account;
        return result;
      }
      return store.getGarage(a.account);
    }});
  ui.context.BoxScenes={current:'garage'};
  const writes=()=>ui.requests.filter(r=>r.options.method==='POST');
  ui.api.open();await client.settle();ui.api.close();
  assert.equal(ui.get('.garage-floor-meet').textContent,'英雄会');
  ui.get('.garage-floor-meet').click();await client.settle();
  assert.equal(ui.api.mode,'meet');
  assert.match(ui.get('.garage-meet-prize').textContent,/预计福利/);
  assert.equal(ui.button('领取今日福利'),undefined);
  assert.match(ui.get('.garage-rank-list').textContent,/匿名车手/);
  ui.button('查看总榜').click();assert.match(ui.get('.garage-rank-score').textContent,/总成绩.*2 朵/);
  ui.button('查看日榜').click();
  ui.advance(dusk-now());await client.settle();
  assert.match(ui.get('.garage-meet-prize').textContent,/今晚可领/);
  ui.button('领取今日福利').click();
  assert.equal(ui.button('查看总榜').disabled,true);
  const old=ui.button('确认领取');
  ui.button('取消').click();old.click();await client.settle();assert.equal(writes().length,0);
  const body=claim(a);
  mismatch=true;ui.button('领取今日福利').click();
  const take=ui.button('确认领取');take.click();take.click();await client.settle();
  assert.equal(writes().length,1);assert.deepEqual({...writes()[0].options.body},body);
  assert.match(ui.get('.garage-growth-status').textContent,/核对/);
  mismatch=false;ui.button('确认领取').click();await client.settle();
  assert.equal(writes().length,2);
  assert.match(ui.get('.garage-meet-prize').textContent,/今日福利已领取/);
  assert.equal(ui.button('领取今日福利'),undefined);
  assert.equal(ui.api.state.energy,meet(a).receipt.after.energy);
  corrupt=true;ui.button('刷新榜单').click();await client.settle();
  assert.ok(ui.button('重试'));assert.equal(ui.get('.garage-meet-board'),null);
  corrupt=false;ui.button('重试').click();await client.settle();
  ui.advance(start+day-now());await client.settle();
  assert.match(ui.get('.garage-rank-score').textContent,/0 朵/);
  ui.button('查看总榜').click();
  assert.match(ui.get('.garage-rank-score').textContent,/2 朵/);
  ui.api.close();assert.equal(ui.intervals.size,0);
});

test('赛车英雄会 · 切换车库时丢弃晚回来的榜单，赛季未开和期满后隐藏入口',async t=>{
  const g=drivers(t,start-1),{a,b,store,now,tick}=g;
  const ui=client.createGarageHarness({profile:a.profile(),now,advance:tick,
    request:url=>url==='/api/garage/ranks'?a.read():store.getGarage(a.account)});
  ui.context.BoxScenes={current:'garage'};
  const open=async()=>{ui.api.open();await client.settle();ui.api.close();};
  await open();assert.equal(ui.get('.garage-floor-meet'),null);
  tick(1);await open();
  ui.defer('all');ui.get('.garage-floor-meet').click();
  const q=ui.requests.at(-1);ui.api.setOwner(b.account);q.resolve();await client.settle();
  assert.equal(ui.get('.garage-meet-board'),null);
  ui.defer(false);ui.api.setOwner(a.account);tick(finish-now());await open();
  ui.get('.garage-floor-meet').click();await client.settle();
  assert.match(ui.get('.garage-rank-score').textContent,/总成绩/);
  assert.equal(ui.button('查看日榜'),undefined);
  ui.advance(end-now());await client.settle();
  assert.equal(ui.get('.garage-floor-meet'),null);
  assert.ok(!ui.requests.some(r=>r.options.method==='POST'));
});
