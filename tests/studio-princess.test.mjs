import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {princessRound} from '../server/princess-round.mjs';
import {magicCount} from '../server/magic-catalog.mjs';
import {review} from '../scripts/review-studio.mjs';

const start=Date.parse('2012-10-11T00:00:00+08:00'),end=Date.parse('2012-10-18T00:00:00+08:00');
const awards=Date.parse('2012-10-20T19:30:00+08:00');
const paint=n=>({action:'submit',forReview:true,content:[['#884d96',6,134,90,n,440],['#fb7825',8,n,181]],requestId:randomUUID()});
const artwork=(n=132,period=start)=>({...paint(n),topic:'princess',marker:'【参赛】',period});
const call=id=>({action:'claimPrincess',id,period:start,confirmed:true});
function fixture(t,opts={}){
  const env=sceneActivity(t,opts),{db,player,filename,now,tick}=env;
  const a=player('纱糖画家'),b=player('山雀听雨'),move=at=>tick(at-now());
  a.visit('paintingRoom',33);b.visit('paintingRoom',20);
  move(start);
  const judge=(command,id,out)=>review(filename,command,id,out,now);
  const enter=(n,by=a)=>by.act(artwork(n)).work.id;
  const change=fn=>{const p=a.profile();fn(p);db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);};
  const wand=()=>magicCount(a.profile().inventory.items,'princessWand');
  return {...env,a,b,move,judge,enter,change,wand};
}
test('十月涂鸦 · 原期、北京时间零点、31 日、闰年和跨年末期保持同一赛程',t=>{
  const {a,move}=fixture(t);
  const rules=()=>a.act({action:'princessRules'}).contest;
  move(start-1);
  assert.equal(rules().next,start);
  assert.throws(()=>a.act(artwork()),{code:'STUDIO_PRINCESS_CLOSED'});
  move(start);const r=rules();
  assert.deepEqual([r.start,r.end,r.station,r.awardsAt,r.marker,r.annual],[start,end,33,awards,'【参赛】',true]);
  assert.ok(r.localAmounts);move(end-1);
  const body=artwork(),work=a.act(body).work;
  assert.equal(work.submittedAt,end-1);move(end);
  assert.equal(a.act(body).replayed,true);
  assert.throws(()=>a.act(artwork(70)),{code:'STUDIO_PRINCESS_CLOSED'});
  assert.equal(a.mine().length,1);
  move(r.next);assert.equal(rules().annual,false);
  assert.throws(()=>a.act(artwork(83)),{code:'STUDIO_PRINCESS_CLOSED'});
  const late=a.act(artwork(75,r.next)).work;
  assert.equal(late.contest.start,r.next);
  for(const year of [2012,2013,2024,2026]){
    const first=Date.UTC(year,9,11)-28800000,next=Date.UTC(year+1,9,11)-28800000;
    let step=first,rounds=0;
    while(step<next){
      const q=princessRound(step);
      assert.equal(q.start,step);assert.ok(q.start<q.end&&q.end<q.awardsAt&&q.awardsAt<q.next);
      assert.equal(princessRound(q.next-1).start,step);
      assert.equal(q.annual,step===first);step=q.next;rounds++;
    }
    assert.equal(step,next);assert.equal(rounds,36);
  }
});

test('十月涂鸦 · 只收标记齐全的主动投稿，普通画、奥运、春日、故事和重复画稿不混入',t=>{
  const {a,b,player,judge,db,tmp}=fixture(t),draft=artwork();
  for(const patch of [{marker:'参赛'},{marker:undefined},{period:null},{hatName:'甜心帽'},{forReview:false},
    {topic:'olympic'},{topic:'spring'},{topic:undefined},{amount:1000}]){
    assert.throws(()=>a.act({...draft,...patch}),e=>e.status===400);
  }
  const writer=player('字字珠玑','book','story');
  for(const bad of [draft,{action:'princessRules'},call('xx')])assert.throws(()=>writer.act(bad),{code:'STUDIO_FIELDS'});
  db.exec("CREATE TRIGGER no_entry BEFORE INSERT ON studio_princess BEGIN SELECT RAISE(ABORT,'no entry'); END;");
  assert.throws(()=>a.act(draft),/no entry/);assert.deepEqual(a.mine(),[]);db.exec('DROP TRIGGER no_entry');
  const {work}=a.act(draft),id=work.id;
  assert.equal(work.topic,'princess');assert.equal(work.contest.marker,'【参赛】');assert.equal(work.state,'pending');
  assert.ok(a.act(draft).replayed);assert.match(judge('list'),/【参赛】十月涂鸦赛 2012-10-11/);
  const file=join(tmp,'ink.svg');judge('preview',id,file);
  assert.match(readFileSync(file,'utf8'),/【参赛】十月涂鸦赛/);
  assert.throws(()=>a.act({...draft,period:start+1}),{code:'STUDIO_REPLAY'});
  const {topic,marker,period,...plain}=draft;
  assert.throws(()=>a.act(plain),{code:'STUDIO_REPLAY'});
  assert.throws(()=>a.act({...plain,requestId:randomUUID()}),{code:'STUDIO_DUPLICATE'});
  assert.throws(()=>b.view(id),{code:'STUDIO_MISSING'});
  assert.throws(()=>judge('princess-award',id),/先审核/);
  assert.doesNotMatch(judge('hat-list'),new RegExp(id));
  for(const other of [paint(331),{...paint(60),topic:'spring'},{...paint(91),topic:'olympic',hatName:'星光'}]){
    const otherId=a.act(other).work.id;judge('approve',otherId);
    assert.throws(()=>judge('princess-award',otherId),/参赛/);
  }
  const list={action:'list',topic:'princess',mine:false,page:1};
  assert.deepEqual(b.act(list).works,[]);judge('approve',id);
  assert.deepEqual(b.act(list).works.map(w=>w.id),[id]);assert.equal(b.view(id).work.contest.won,false);
  assert.equal(a.act({...list,mine:true}).works.length,1);
  assert.throws(()=>judge('hat-grand',id),/奥运/);
  assert.throws(()=>a.act({action:'claimSpringHat',id}),{code:'STUDIO_SPRING'});
  a.withdraw(id);assert.deepEqual(b.act(list).works,[]);assert.equal(db.prepare('SELECT count(*) n FROM studio_princess').get().n,0);
});

test('十月涂鸦 · 截稿后评奖，33 号站台 19:30 颁奖，访客只看作品，不见收据',t=>{
  const {a,b,judge,enter,move,tick,wand}=fixture(t);
  const first=enter(101),second=enter(121);
  judge('approve',first);judge('approve',second);move(end-1);
  assert.throws(()=>judge('princess-award',first),/截稿/);assert.doesNotMatch(judge('princess-list'),new RegExp(first));
  tick();assert.match(judge('princess-list'),new RegExp(first));
  assert.match(judge('princess-award',first),/33 号站台/);
  assert.throws(()=>judge('princess-award',second),/已经获奖/);
  assert.doesNotMatch(judge('princess-list'),new RegExp(second));
  move(awards-1);assert.equal(a.view(first).work.contest.won,false);assert.equal(b.view(first).work.contest.announced,false);
  assert.throws(()=>a.act(call(first)),{code:'STUDIO_PRINCESS_EARLY'});
  tick();assert.equal(a.view(first).work.contest.claimed,false);assert.equal(b.view(first).work.contest.won,true);
  assert.equal(b.view(first).work.contest.claimed,undefined);assert.equal(a.view(second).work.contest.won,false);
  assert.throws(()=>a.act(call(second)),{code:'STUDIO_PRINCESS_AWARD'});
  b.visit('paintingRoom',33);assert.throws(()=>b.act(call(first)),{code:'STUDIO_PRINCESS_ENTRY'});
  a.visit('paintingRoom',8);assert.throws(()=>a.act(call(first)),{code:'STUDIO_PRINCESS_STATION'});
  a.visit('paintingRoom',33);assert.equal(wand(),0);
  for(const extras of [{confirmed:false},{amount:9000},{action:'princess-award'},{marker:'【参赛】'},{period:''}]){
    assert.throws(()=>a.act({...call(first),...extras}),e=>e.status===400);
  }
  const res=a.act(call(first));assert.equal(res.replayed,false);assert.ok(res.work.contest.claimed);
  assert.equal(wand(),1);assert.equal(a.profile().coins,4000);assert.equal(res.receipt.claimedAt,awards);
  assert.equal(b.profile().coins,3000);assert.equal(b.view(first).work.contest.claimed,undefined);
  assert.equal(a.act(call(first)).replayed,true);assert.deepEqual(a.act(call(first)).receipt,res.receipt);
  assert.equal(wand(),1);assert.equal(a.profile().coins,4000);
});

test('十月涂鸦 · 撤稿、退回和复核保留已领名额，未领名额可另评',t=>{
  const {a,judge,move,enter,db,wand}=fixture(t);
  const ids=[81,82,83,84].map(i=>enter(i));
  for(const id of ids)judge('approve',id);
  move(awards);
  judge('princess-award',ids[0]);a.withdraw(ids[0]);
  judge('princess-award',ids[1]);judge('reject',ids[1]);
  for(const id of ids.slice(0,2))assert.throws(()=>a.act(call(id)),{code:'STUDIO_PRINCESS_ENTRY'});
  judge('princess-award',ids[2]);a.act(call(ids[2]));a.withdraw(ids[2]);
  assert.throws(()=>judge('princess-award',ids[3]),/已经获奖/);
  assert.equal(db.prepare('SELECT count(*) n FROM studio_princess_awards WHERE receipt IS NOT NULL').get().n,1);
  assert.equal(wand(),1);
});

test('十月涂鸦 · 超额、库存上限和存档失败不发半份，重试复用原收据',t=>{
  const {a,judge,move,enter,change,db,wand}=fixture(t),id=enter(63),take=()=>a.act(call(id));
  judge('approve',id);move(awards);judge('princess-award',id);
  change(p=>p.coins=999999001);assert.throws(take,{code:'STUDIO_PRINCESS_LIMIT'});assert.equal(wand(),0);
  change(p=>{p.coins=3000;p.inventory.items=[['公主魔法棒','princessWand',3,1000000]];});
  assert.throws(take,{code:'STUDIO_PRINCESS_FULL'});assert.equal(a.profile().coins,3000);
  change(p=>p.inventory.items[0][3]=4);
  db.exec("CREATE TRIGGER no_coin BEFORE UPDATE OF profile ON users BEGIN SELECT RAISE(ABORT,'later'); END;");
  assert.throws(take,/later/);assert.equal(wand(),4);
  assert.equal(db.prepare('SELECT receipt FROM studio_princess_awards').get().receipt,null);
  db.exec('DROP TRIGGER no_coin');
  const paid=take();assert.equal(wand(),5);assert.equal(paid.receipt.owned,5);
  change(p=>{p.inventory.items=[];p.coins=250;});
  assert.deepEqual(take().receipt,paid.receipt);assert.equal(wand(),0);assert.equal(a.profile().coins,250);
});

test('十月涂鸦 · 两次并发确认只获一份，暂停可查老单，离场无法写入',async t=>{
  let draining=false;
  const env=fixture(t,{isDeploymentDraining:()=>draining});
  const {a,judge,move,enter,actors}=env;
  const api=await activityApi(t,env),post=b=>api(a,'paint/action',b);
  draining=true;assert.equal((await post(artwork())).status,503);draining=false;
  const id=enter(93);
  judge('approve',id);move(awards);judge('princess-award',id);
  draining=true;assert.equal((await post(call(id))).status,503);draining=false;
  const rs=await Promise.all([post(call(id)),post(call(id))]);
  assert.ok(rs.every(r=>r.status===200));assert.notEqual(rs[0].replayed,rs[1].replayed);
  assert.deepEqual(rs[0].receipt,rs[1].receipt);
  draining=true;assert.equal((await post(call(id))).replayed,true);
  a.visit('1');assert.equal((await post(call(id))).status,409);
  a.visit('paintingRoom',33);actors.delete(a.account);assert.equal((await post(call(id))).status,409);
});
