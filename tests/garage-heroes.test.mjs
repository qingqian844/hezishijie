import test from 'node:test';
import assert from 'node:assert/strict';
import {heroWeek} from '../server/garage-heroes.mjs';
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
