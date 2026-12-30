import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {taleClub,first,second} from './helpers/tuitui-tales.mjs';
import {activityApi} from './helpers/scene-activity.mjs';
import {magicCount,magicItem} from '../server/magic-catalog.mjs';
import {story,places,tricks,prizes,period,week} from '../public/legacy/canvas/moodnote/tale-book.mjs';

const error=s=>({code:'TALE_'+s});
const start=Date.parse('2012-11-01T00:00:00+08:00');
const when=start+week;
const count=(p,id)=>magicCount(p.profile().inventory.items,id);
test('分享你的秘密 · 原期次按北京零时封榜，六十四个虚构故事只接受对应题库键',t=>{
  assert.equal(period(start),start);
  assert.equal(when,Date.parse('2012-11-08T00:00:00+08:00'));
  assert.equal(period(when-1),start);assert.equal(period(when),when);
  const variants=new Set();
  for(const [p] of places)for(const [k,,,tails] of tricks)for(const [e] of tails)variants.add(story([p,k,e]));
  assert.equal(variants.size,64);assert.ok(!variants.has(null));
  assert.equal(magicItem('scepter').packSize,20);assert.equal(prizes.chosen.sourceId,'16049');
  assert.equal(prizes.joined.sourceId,'16003');
  const {writer,db}=taleClub(t),a=writer();
  const preview=a.body('preview',{parts:first}),before=a.profile();
  assert.ok(a.post(preview).preview.stamp);assert.equal(a.get().tales.entry,null);
  for(const parts of [['pier','cloud','noon'],['pier','cloud','私密文字'],['__proto__','wind','lid'],[...first,'name'],{},42])
    assert.throws(()=>a.post({...preview,parts}),error('FORM'));
  for(const extra of [{text:'不可提交'},{name:'不可提交'},{peer:'昵称'},{url:'外链'},{award:'chosen'},{confirmed:true}])
    assert.throws(()=>a.post({...preview,...extra}),error('FORM'));
  assert.equal(db.prepare('SELECT count(*) n FROM tuitui_tale_entries').get().n,0);
  assert.deepEqual(before,a.profile());
});
test('分享你的秘密 · 改字重看、本人确认、撤回再参加、同单复核与截止边界',t=>{
  const {writer,db,now,tick}=taleClub(t),a=writer(),b=writer('蓝星'),o=a.order();
  assert.throws(()=>a.post({...o,confirmed:false}),error('FORM'));
  assert.throws(()=>a.post({...o,parts:second}),error('PREVIEW'));
  assert.throws(()=>b.post(o),error('ROOM'));
  assert.throws(()=>b.post({...o,owner:b.account}),error('STALE'));
  const r=a.post(o);assert.deepEqual(r.tales.entry,first);
  assert.deepEqual(a.check(o.requestId).receipt,r.receipt);
  assert.equal(a.post(o).replayed,true);assert.equal(b.check(o.requestId).receipt,null);
  assert.throws(()=>a.post({...o,parts:second}),error('CONFLICT'));
  assert.throws(()=>a.post({...o,requestId:randomUUID()}),error('STALE'));
  assert.throws(()=>a.enter(),error('ENTERED'));
  assert.throws(()=>a.claim(start),error('OPEN'));
  const token=()=>db.prepare('SELECT token FROM tuitui_tale_entries WHERE account=?').get(a.account).token;
  const old=token();a.post(a.body('withdraw'));assert.equal(a.get().tales.total,0);
  assert.equal(a.check(o.requestId).tales.entry,null);
  assert.throws(()=>a.post(a.body('withdraw')),error('EMPTY'));
  tick(when-now()-1);
  assert.deepEqual(a.enter(second).tales.entry,second);assert.equal(token(),old);
  const withdraw=a.body('withdraw'),late=b.order();
  tick(1);
  assert.throws(()=>a.post(withdraw),error('CLOSED'));assert.throws(()=>b.post(late),error('CLOSED'));
  assert.throws(()=>b.read(start),error('PERIOD'));
  assert.equal(a.get().tales.entry,null);assert.equal(a.read(start).tales.total,1);
  assert.deepEqual(a.read(start).tales.picks,[second]);
});
test('分享你的秘密 · 匿名评审优先少见组合，足五人选五人，其余只领聚光灯，重开仍为原榜',t=>{
  const {writer,tick,db}=taleClub(t),names=['杏仁','糖球','吐司','青鸟','荷叶','薄荷','云朵','谷雨'];
  const people=names.map(writer);people.forEach((p,i)=>p.enter(i===7?second:first));
  const panel=people[0].get().tales;
  assert.equal(panel.total,8);assert.deepEqual(panel.picks,[]);assert.equal(panel.award,null);
  tick(week);
  const winner=people.at(-1),firstPage=winner.read(start).tales;
  assert.equal(firstPage.award,'chosen');assert.equal(firstPage.picks.length,5);
  assert.deepEqual(firstPage.picks[0],second);
  const text=JSON.stringify(firstPage);
  for(const p of people.slice(0,-1))assert.ok(!text.includes(p.account)&&!text.includes(p.profile().name));
  const results={chosen:0,joined:0};
  for(const p of people){
    const v=p.read(start).tales,cost=p.profile().coins;
    assert.deepEqual(v.picks,firstPage.picks);
    results[v.award]++;
    const body=p.body('claim',{},v);
    assert.throws(()=>p.post({...body,quantity:800}),error('FORM'));
    const sent=p.post(body),{item,sourceId,quantity}=prizes[v.award];
    const replay=p.check(body.requestId);
    assert.equal(sent.receipt.quantity,quantity);assert.equal(sent.receipt.sourceId,sourceId);
    assert.deepEqual(sent.receipt,replay.receipt);assert.equal(replay.replayed,true);
    assert.equal(p.post(body).replayed,true);
    assert.throws(()=>p.claim(start),error('CLAIMED'));
    assert.equal(count(p,item),quantity);assert.equal(count(p,item==='scepter'?'spotlight':'scepter'),0);
    assert.equal(count(p,'princessWand'),0);assert.equal(p.profile().coins,cost);
    assert.equal(p.get().tales.past[0].claimed,true);
  }
  assert.deepEqual(results,{chosen:5,joined:3});
  assert.equal(db.prepare('SELECT count(*) n FROM tuitui_tale_rounds').get().n,1);
});
test('分享你的秘密 · 参与不足五人不虚构候选，两个期次可逆序补领，撤回者不入榜',t=>{
  const {writer,tick}=taleClub(t),a=writer(),b=writer('退出者'),c=writer('糖粒');
  a.enter(first);b.enter(second);c.enter(second);b.post(b.body('withdraw'));tick(week);
  a.enter(second);tick(week);
  assert.equal(b.get().tales.past.length,0);assert.throws(()=>b.read(start),error('PERIOD'));
  assert.equal(c.read(start).tales.picks.length,2);
  const award=a.claim(when);assert.equal(award.receipt.after,40);
  assert.equal(a.claim(start).receipt.after,80);assert.equal(a.check(award.receipt.requestId).receipt.after,40);
  assert.equal(count(a,'scepter'),80);assert.equal(count(a,'spotlight'),0);
});
test('分享你的秘密 · 断开站台、换场旧票、落单失败及背包满均不吞奖',t=>{
  const {writer,db,actors,tick}=taleClub(t),a=writer();
  const old=a.order();actors.delete(a.account);assert.throws(()=>a.get(),error('ROOM'));
  a.visit('4');assert.throws(()=>a.post(old),error('ROOM'));a.enter(first);tick(week);
  const o=a.body('claim',{},a.read(start).tales),profile=a.profile();
  function save(p){db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),a.account);}
  const full=structuredClone(profile);full.inventory.items.push(['魔法权杖','scepter',3,999970]);save(full);
  assert.throws(()=>a.post(o),error('BAG'));assert.equal(a.read(start).tales.claim,null);
  save(profile);db.exec("CREATE TRIGGER tale_abort BEFORE INSERT ON tuitui_tale_orders BEGIN SELECT RAISE(ABORT,'tale order');END;");
  assert.throws(()=>a.post(o),/tale order/);assert.equal(count(a,'scepter'),0);
  assert.equal(a.check(o.requestId).receipt,null);assert.equal(a.read(start).tales.claim,null);
  db.exec('DROP TRIGGER tale_abort');assert.equal(a.post(o).receipt.after,40);
});
test('分享你的秘密 · 回环 HTTP 按本人会话预览、投稿、翻期与并发领奖，点歌台仍独立',async t=>{
  const club=taleClub(t),a=club.writer(),send=await activityApi(t,club);
  const get='tuitui/tales',post=get+'/action';
  assert.equal((await send(null,get)).status,401);
  assert.equal((await send(a,get)).tales.theme,'secret-tales');
  assert.equal((await send(a,post,a.body('preview',{parts:second}))).status,200);
  const order=a.order(second);
  assert.equal((await send(a,post,order)).status,200);
  club.tick(week);Object.assign(a.context,club.store.createSession(a.account));a.visit('7');
  const v=await send(a,post,{action:'read',period:start});
  assert.equal(v.status,200);const body=a.body('claim',{},v.tales);
  const both=await Promise.all([send(a,post,body),send(a,post,body)]);
  assert.deepEqual(both.map(r=>r.status),[200,200]);
  assert.equal(both.filter(r=>r.replayed).length,1);
  assert.equal(count(a,'scepter'),40);
  assert.equal((await send(a,'tuitui/dedications')).dedications.dayCount,0);
});

test('分享你的秘密 · 正好五人全部入选，切换期间不提前定榜或写回单',t=>{
  let pause=false;
  const {writer,db,tick}=taleClub(t,{isDeploymentDraining:()=>pause});
  const people=['小米','蛋挞','玉米','白露','青山'].map(writer);
  const order=people[0].order(first);
  pause=true;assert.throws(()=>people[0].post(order),error('PAUSE'));
  assert.equal(people[0].check(order.requestId).receipt,null);
  pause=false;people[0].post(order);people.slice(1).forEach(p=>p.enter(first));tick(week);
  pause=true;assert.throws(()=>people[1].read(start),error('PAUSE'));
  assert.equal(db.prepare('SELECT count(*) n FROM tuitui_tale_rounds').get().n,0);
  pause=false;
  for(const p of people){
    const v=p.read(start).tales;
    assert.equal(v.award,'chosen');assert.equal(v.picks.length,5);
    assert.ok(v.picks.every(row=>row.join('.')===first.join('.')));
  }
  const p=people[3],claim=p.body('claim',{},p.read(start).tales);
  pause=true;assert.throws(()=>p.post(claim),error('PAUSE'));assert.equal(count(p,'scepter'),0);
  pause=false;assert.equal(p.post(claim).receipt.after,40);
});
