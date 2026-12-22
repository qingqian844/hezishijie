import test from 'node:test';
import assert from 'node:assert/strict';
import {heroWeek} from '../server/garage-heroes.mjs';
import {equipmentUntil} from '../server/equipment-expiry.mjs';
import {fleaItemDescriptor} from '../server/flea-catalog.mjs';
import {dropExpiredRentals} from '../server/quay.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';

const week=7*86400000;
function drivers(t){
  const scene=sceneActivity(t),{actors,store,tick,now}=scene;
  function add(name,server=1){
    const p=scene.player(name,'garage');
    const enter=server=>{p.visit('garage',server);actors.get(p.account).owner=p.account;};enter(server);
    const act=body=>store.garageAction(p.account,body,p.context);
    const instanceId=act({action:'claimStarter'}).garage.cars[0].instanceId;
    const read=()=>store.getGarage(p.account).garage;
    const book=()=>store.getGarageHeroes(p.account,p.context);
    const offer=()=>({action:'startRally',instanceId,previousRaceId:read().race?.raceId??null,
      heroServer:p.profile().server,heroWeek:heroWeek(now())});
    const start=()=>act(offer()).race;
    const finish=r=>{if(now()<r.readyAt)tick(r.readyAt-now());return act({action:'finishRace',raceId:r.raceId});};
    return {...p,enter,act,read,book,offer,start,finish,instanceId};
  }
  return {...scene,add};
}
test('英雄会须在本人车库主动报名，榜单只来自服务端同服计时，普通比赛与提前、放弃、过期不计',async t=>{
  const x=drivers(t),a=x.add('纸飞机'),b=x.add('雨点'),c=x.add('红枣',2),req=await activityApi(t,x);
  const board=p=>req(p,'garage/heroes'),post=data=>req(a,'garage/action',data);
  assert.equal((await board(null)).status,401);
  assert.equal((await req(a,'garage/heroes?server=2')).status,400);
  const room=x.actors.get(a.account);room.owner=b.account;
  assert.equal((await board(a)).code,'GARAGE_RALLY_ROOM');room.owner=a.account;
  const first=await board(a);assert.equal(first.current.personal,null);assert.equal(first.current.rows.length,0);
  const offer=a.offer(),initial=a.read();
  for(const extra of [{heroServer:2},{heroWeek:first.previous.week},{heroWeek:null},{ms:100},{rank:1},{hero:true}]){
    const reply=await post({...offer,...extra});assert.ok([400,409].includes(reply.status),reply.message);
  }
  assert.equal(a.read().energy,initial.energy);
  const {heroServer,heroWeek:when,...normal}=offer;a.finish(a.act(normal).race);
  const left=a.start();a.act({action:'abandonRace',raceId:left.raceId});
  a.start();x.tick(900000);assert.equal(a.read().race.status,'abandoned');
  assert.equal((await board(a)).current.personal,null);
  const {race}=await post(a.offer());assert.equal(race.hero.server,heroServer);assert.equal(race.hero.week,when);
  const end={action:'finishRace',raceId:race.raceId};
  assert.equal((await post(end)).code,'GARAGE_RACE_NOT_READY');
  x.tick(2700);const fast=await post({action:'rallyBoost',raceId:race.raceId,stage:0});
  assert.equal(fast.status,200);x.tick(fast.garage.race.readyAt-x.now());
  const both=await Promise.all([post(end),post(end)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  const ms=race.racers.find(c=>c.player).durationMs-1200;
  assert.equal(both.find(r=>r.status===200).race.hero.ms,ms);
  const personal={rank:1,ms,boosts:1};
  assert.deepEqual((await board(a)).current.personal,personal);
  const other=await board(b);
  assert.deepEqual(other.current.rows,[{...personal,name:'纸飞机',mine:false}]);assert.equal(other.current.personal,null);
  assert.doesNotMatch(JSON.stringify(other),/account|session|raceId|inventory|instanceId|reached/i);
  assert.deepEqual((await board(c)).current.rows,[]);
  assert.equal(x.db.prepare('SELECT count(*) AS n FROM garage_hero_best').get().n,1);
});
test('北京时间周一结榜，跨周与换服只结算普通比赛，不追记或挪到新榜',t=>{
  const x=drivers(t),a=x.add('飞腾');
  assert.equal(new Date(a.book().current.week).toISOString(),'2026-12-06T16:00:00.000Z');
  const r=a.start();a.enter(2);assert.equal(a.finish(r).race.hero.status,'closed');assert.deepEqual(a.book().current.rows,[]);
  a.enter(1);assert.equal(a.book().current.personal,null);
  const old=a.finish(a.start());assert.ok(old.race.reward.coins>0);
  const prev=a.book().current;x.tick(prev.week+week-x.now()-1);
  const late=a.start();assert.equal(a.finish(late).race.hero.status,'closed');
  assert.deepEqual(a.book().previous,prev);assert.deepEqual(a.book().current.rows,[]);
  assert.throws(()=>a.act({...a.offer(),heroWeek:prev.week}),{code:'GARAGE_HERO_CHANGED'});
  x.tick(week);assert.equal(a.book().previous.personal,null);
});
test('前十规则：本人只取最快，平秒先到优先，双向屏蔽隐藏昵称但不改变名次',t=>{
  const x=drivers(t),people=Array.from({length:11},(_,n)=>x.add('车手'+String.fromCharCode(65+n)));
  const put=x.db.prepare('INSERT INTO garage_hero_best VALUES(?,?,?,?,?,?)');
  for(const [n,p] of people.entries())put.run(1,heroWeek(x.now()),p.account,27000,n%4,x.now()+n);
  const [first,second]=people,tail=people.at(-1);
  assert.equal(tail.book().current.personal.rank,11);assert.equal(tail.book().current.rows.length,10);
  const prior=first.book().current;
  assert.equal(first.finish(first.start()).race.hero.status,'kept');
  assert.deepEqual(first.book().current,prior);
  x.db.prepare('INSERT INTO social_blocks VALUES(?,?,?)').run(second.account,first.account,x.now());
  assert.deepEqual(first.book().current.rows[1],{rank:2,hidden:true});
  assert.deepEqual(second.book().current.rows[0],{rank:1,hidden:true});
  assert.equal(second.book().current.personal.rank,2);
  x.db.prepare('UPDATE garage_hero_best SET ms=99999 WHERE account=?').run(tail.account);
  assert.equal(tail.finish(tail.start()).race.hero.status,'best');
  assert.equal(tail.book().current.personal.rank,11);
});
test('记榜、普通结算与进度在同一事务；落盘失败后仍可取成绩',t=>{
  const x=drivers(t),a=x.add('工具小子'),race=a.start(),wallet=a.profile().coins;
  x.db.exec("CREATE TRIGGER fail_best BEFORE UPDATE ON garage_state BEGIN SELECT RAISE(ABORT,'save failed');END");
  assert.throws(()=>a.finish(race),/save failed/);
  assert.equal(a.book().current.personal,null);assert.equal(a.read().race.status,'active');assert.equal(a.profile().coins,wallet);
  x.db.exec('DROP TRIGGER fail_best');assert.equal(a.finish(race).race.hero.status,'best');
  assert.equal(a.book().current.personal.rank,1);assert.ok(a.profile().coins>wallet);
});

const take=(a,hat='10260')=>({action:'claimHeroHat',heroServer:a.profile().server,heroWeek:a.book().previous.week,hat});
function lastWeek(x,a,server=1){
  a.enter(server);a.finish(a.start());x.tick(a.book().endsAt-x.now());
}
test('本人主动领取英雄会两顶帽，跨账号、跨服、重放和过期，服装与余额不代改',async t=>{
  const x=drivers(t),a=x.add('车库前十'),b=x.add('车库访客'),req=await activityApi(t,x);
  const post=(p,body)=>req(p,'garage/action',body);
  const before=a.book().current.week;
  a.finish(a.start());
  assert.deepEqual(a.book().prizes.map(r=>r.status),['locked','locked']);
  assert.throws(()=>a.act({...take(a),heroWeek:before}),{code:'GARAGE_HERO_CHANGED'});
  x.tick(a.book().endsAt-x.now());
  assert.deepEqual(a.book().prizes.map(r=>r.status),['ready','ready']);
  const body=take(a,'10261');
  assert.equal((await post(b,body)).code,'GARAGE_HERO_RANK');
  for(const patch of [{rank:1},{hat:'10181'},{hat:10261},{heroWeek:''},{expires:0},{account:a.account}]){
    assert.equal((await post(a,{...body,...patch})).status,400);
  }
  a.enter(2);assert.equal((await post(a,body)).code,'GARAGE_HERO_CHANGED');a.enter(1);
  const live=x.actors.get(a.account);live.owner=b.account;
  assert.equal((await post(a,body)).code,'GARAGE_RALLY_ROOM');live.owner=a.account;
  // Switching servers writes the position; count only the two simultaneous claims.
  const initial=a.profile();
  const results=await Promise.all([post(a,body),post(a,body)]);
  assert.ok(results.every(r=>r.status===200));assert.equal(results.filter(r=>r.replayed).length,1);
  const expiry=equipmentUntil(x.now(),3),after=a.profile();
  assert.deepEqual(after.inventory.caps.at(-1),['10261','金牌赛车帽',0,expiry,'garage-hero-v1']);
  assert.equal(after.revision,initial.revision+1);assert.deepEqual(after.outfit,initial.outfit);
  assert.equal(after.coins,initial.coins);assert.equal(after.bankCoins,initial.bankCoins);
  assert.equal(fleaItemDescriptor('caps',after.inventory.caps.at(-1)),null);
  const normal=a.act(take(a));assert.equal(normal.hat.id,'10260');assert.equal(normal.hat.expires,expiry);
  assert.deepEqual(normal.heroes.prizes.map(p=>p.status),['claimed','claimed']);
  a.enter(2);assert.throws(()=>a.act(take(a,'10261')),{code:'GARAGE_HERO_CLAIMED'});a.enter(1);
  const wear=()=>x.store.updateProfile(a.account,{outfit:{hat:'10261'}});wear();
  x.tick(expiry-x.now()-1);assert.equal(a.profile().outfit.hat,'10261');
  x.tick(1);assert.equal(a.profile().outfit.hat,'default');
  assert.deepEqual(a.profile().inventory.caps,initial.inventory.caps);
  assert.throws(wear,{code:'ITEM_NOT_OWNED'});assert.throws(()=>a.act(body),{code:'GARAGE_HERO_CHANGED'});
});
test('金牌只给上周前十；第十一名仍有普通赛车帽，刷新不累计时长或挤掉原帽',t=>{
  const x=drivers(t),a=x.add('第十一名'),put=x.db.prepare('INSERT INTO garage_hero_best VALUES(?,?,?,?,?,?)');
  const racers=Array.from({length:10},(_,n)=>x.add('前排'+String.fromCharCode(65+n)));
  for(const [n,p] of racers.entries())put.run(1,heroWeek(x.now()),p.account,21000+n,0,x.now()+n);
  lastWeek(x,a);
  assert.equal(a.book().previous.personal.rank,11);
  assert.equal(racers[9].book().previous.personal.rank,10);
  assert.equal(racers[9].act(take(racers[9],'10261')).hat.id,'10261');
  assert.deepEqual(a.book().prizes.map(p=>p.status),['ready','locked']);
  assert.throws(()=>a.act(take(a,'10261')),{code:'GARAGE_HERO_RANK'});
  const once=a.act(take(a));x.store.updateProfile(a.account,{outfit:{hat:'10260'}});
  lastWeek(x,a);assert.equal(a.book().prizes[0].status,'renew');
  const renewal=a.act(take(a));assert.equal(renewal.hat.expires,equipmentUntil(x.now(),3));
  assert.ok(renewal.hat.expires>once.hat.expires);
  assert.equal(a.profile().inventory.caps.filter(r=>r[0]==='10260').length,1);
  assert.equal(a.profile().outfit.hat,'10260');
  x.tick(3600000);const read=a.act(take(a));assert.ok(read.replayed);assert.equal(read.hat.expires,renewal.hat.expires);
});
test('发奖写入失败或已有永久帽不会损失资格，不覆盖旧物品',t=>{
  const x=drivers(t),a=x.add('日期边界');lastWeek(x,a);
  const put=x.db.prepare("UPDATE users SET profile=json_set(profile,'$.inventory.caps',json(?)) WHERE account=?");
  const old=['10261','旧金帽',0,1];
  put.run(JSON.stringify([old]),a.account);
  assert.equal(a.book().prizes[1].status,'owned');assert.throws(()=>a.act(take(a,'10261')),{code:'GARAGE_HERO_OWNED'});
  x.db.exec("CREATE TRIGGER fail_prize BEFORE UPDATE ON users BEGIN SELECT RAISE(ABORT,'disk full');END");
  assert.throws(()=>a.act(take(a)),/disk full/);assert.equal(a.book().prizes[0].status,'ready');
  x.db.exec('DROP TRIGGER fail_prize');a.act(take(a));
  assert.deepEqual(a.profile().inventory.caps[0],old);
  const p={inventory:{caps:[old,['10260','赛车帽',0,3,'garage-hero-v1'],['777','旧帽',0,3,'garage-hero-v1']]},outfit:{hat:'10260'}};
  assert.equal(dropExpiredRentals(p,3),true);assert.equal(p.outfit.hat,'default');assert.equal(p.inventory.caps.length,2);
});
test('赛车帽按北京时间三个月计算，月末和闰日只向目标月份截断',()=>{
  for(const [from,to] of [['2027-11-30','2028-02-29'],['2026-11-30','2027-02-28'],['2026-01-31','2026-04-30'],['2026-08-31','2026-11-30'],['2026-03-30','2026-06-30']]){
    const time=d=>Date.parse(d+'T00:15:34.123+08:00');assert.equal(equipmentUntil(time(from),3),time(to));
  }
});

test('英雄会 · 同榜第 100 名领蓝帽，第 101 名无新奖，不能用客户端名次或另服成绩代领',async t=>{
 const x=drivers(t),blue=x.add('蓝风车'),below=x.add('绿风车'),req=await activityApi(t,x);
 const at=heroWeek(x.now()),put=x.db.prepare('INSERT INTO garage_hero_best VALUES(?,?,?,?,?,?)');
 for(let n=0;n<99;n++){
  const person=x.store.createUser({name:'车手'+String.fromCharCode(65+Math.floor(n/26),65+n%26),passwordHash:'scrypt$isolated-rank'});
  put.run(1,at,person.account,21000+n,1,x.now());
 }
 put.run(2,at,below.account,19000,3,x.now());
 blue.finish(blue.start());x.tick(1);
 // Same time, settled a millisecond later. Let the ordering decide the cutoff.
 put.run(1,at,below.account,blue.book().current.personal.ms,0,x.now());
 x.tick(blue.book().endsAt-x.now());
 assert.equal(blue.book().previous.personal.rank,100);assert.equal(below.book().previous.personal.rank,101);
 assert.equal(blue.book().previous.rows.length,10);assert.equal(below.book().previous.rows.length,10);
 assert.deepEqual(blue.book().prizes.map(p=>[p.id,p.top,p.status]),[['10260',100,'ready'],['10261',10,'locked']]);
 assert.deepEqual(below.book().prizes.map(p=>p.status),['locked','locked']);
 const saved=below.profile();
 for(const fields of [{top:101},{rank:100},{color:'blue'}]){
  assert.equal((await req(below,'garage/action',{...take(below),...fields})).status,400);
 }
 assert.equal((await req(below,'garage/action',take(below))).code,'GARAGE_HERO_RANK');
 assert.equal((await req(blue,'garage/action',take(blue,'10261'))).code,'GARAGE_HERO_RANK');
 assert.deepEqual(below.profile(),saved);
 const a=blue.act(take(blue));assert.equal(a.hat.id,'10260');assert.equal(blue.act(take(blue)).replayed,true);
 assert.equal(x.db.prepare('SELECT position FROM garage_hero_hats WHERE account=?').get(blue.account).position,100);
 assert.equal(blue.profile().inventory.caps.filter(row=>row[0]==='10260').length,1);
 // Existing receipts above the new cutoff are immutable. This fixture is
 // an already issued hat from a pre-434 season, independent of new claims.
 const expires=equipmentUntil(x.now(),3);
 x.db.prepare('INSERT INTO garage_hero_hats VALUES(?,?,?,?,?,?,?)').run(below.account,at,'10260',1,101,x.now(),expires);
 assert.equal(below.book().prizes[0].status,'claimed');
 const replay=below.act(take(below));assert.equal(replay.replayed,true);assert.equal(replay.hat.expires,expires);
 assert.deepEqual(below.profile(),saved);
});
