import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {sceneActivity} from './helpers/scene-activity.mjs';
import {calendar,saved,valid} from '../public/legacy/canvas/science-week/science-state.mjs';

const monday=Date.parse('2026-12-14T00:00:00+08:00'),DAY=86400000;
const legacy=f=>readFileSync(new URL('../public/legacy/'+f,import.meta.url),'utf8');
function fixture(t){
  const x=sceneActivity(t),{store,tick,now,db}=x;
  tick(monday-now());
  const {account,context,visit}=x.player('科普小盒','1');
  const read=week=>store.getScienceWeek(account,context,week);
  const actor={account,server:1,scene:'1'};
  function change(server){
    Object.assign(context,store.createSession(account));
    visit('1',server);actor.server=server;
  }
  function send(action,day,extra={},week){
    const old=read(week).science;
    day??=['enroll','claim'].includes(action)?0:old.weekday;
    const ticket=day?old.days[day-1].ticket:old.ticket;
    const body={action,requestId:randomUUID(),ticket,week:old.week,day,confirmed:true,...extra};
    const order={action,requestId:body.requestId,week:old.week,day,account,server:actor.server,
      index:extra.index??null,choice:extra.choice??null};
    const packet=store.scienceWeekAction(account,body,context);
    assert.ok(valid(packet,actor,old,body,order),action);
    return {order,body,old,packet};
  }
  function check(order){
    const old=read().science,body={action:'check',requestId:order.requestId};
    const packet=store.scienceWeekAction(account,body,context);
    assert.ok(valid(packet,actor,old,body,order),'check');
    return {order,body,old,packet};
  }
  function play(day,points){
    const {packet}=send('open',day);
    const items=JSON.parse(db.prepare("SELECT paper FROM science_week_steps WHERE account=? AND week=? AND day=? AND action='open'")
      .get(account,packet.science.week,day).paper);
    for(const {index,answer}of items)send('answer',day,{index,choice:index<=points?answer:(answer+1)%3});
    assert.equal(read().science.days[day-1].status,'ready');
    return send('submit',day);
  }
  return {actor,tick,read,send,check,change,play};
}
function reject(x,command,damage){
  const {packet,old,body,order}=structuredClone(command);
  damage(packet,old,body,order);
  assert.equal(Boolean(valid(packet,x.actor,old,body,order)),false);
}

test('科普周按北京时间换周，旧周和本周不能串读，异号和异站都不接收',t=>{
  const {read,actor}=fixture(t);
  assert.deepEqual(calendar(monday-1),{today:'2026-12-13',weekday:7,currentWeek:'2026-12-07',previousWeek:'2026-11-30'});
  const now=read(),week=now.science.previousWeek,old=read(week);
  assert.ok(valid(now,actor));assert.ok(valid(old,actor,null,null,null,week));
  assert.equal(valid(old,actor),false);assert.equal(valid(now,actor,null,null,null,week),false);
  for(const field of [{account:'旁观者'},{server:20},{scene:'7'}])assert.equal(valid(now,{...actor,...field}),false);
  assert.equal(valid({...now,serverTime:monday-1},actor),false);
});

test('五科每题都要匹配原票，未交卷的题不能带答案、得分或讲解',t=>{
  const x=fixture(t);
  x.send('enroll');
  const opened=x.send('open');
  for(const key of ['answer','choice','correct','why'])reject(x,opened,r=>{r.science.days[0].question[key]=0;});
  reject(x,opened,r=>{r.science.days[0].score=1;});
  reject(x,opened,r=>{r.science.days[0].review=[{}];});
  reject(x,opened,r=>{r.science.days[0].question.options=['甲','甲','乙'];});
  const first=x.send('answer',1,{index:1,choice:2});
  reject(x,first,(r,s,b)=>{b.ticket=s.days[1].ticket;});
  reject(x,first,(r,s,b)=>{b.choice=1;});
  reject(x,first,r=>{r.receipt.index=2;});
  reject(x,first,r=>{r.science.history[2].choice=0;});
  reject(x,first,r=>{r.science.days[0].question.index=4;});
  assert.equal(valid(opened.packet,x.actor,first.packet.science,opened.body,opened.order),false);
});

test('换站续答保留原站回单和所选项，跨周不补开',t=>{
  const x=fixture(t);x.send('enroll');x.send('open');
  const {order}=x.send('answer',1,{index:1,choice:2});
  assert.ok(saved(order,x.actor.account));
  for(const change of [{index:0},{choice:3},{day:8},{week:'2026-12-15'},{requestId:'short'},{action:'check'}])
    assert.equal(saved({...order,...change},x.actor.account),false);
  assert.equal(saved(order,'其他人'),false);
  x.tick(DAY);x.change(20);
  const ack=x.check(order);
  assert.equal(ack.packet.receipt.server,1);assert.equal(ack.packet.science.server,20);
  assert.equal(ack.packet.science.days[0].question.index,2);
  reject(x,ack,r=>{r.receipt.server=20;});
  reject(x,ack,r=>{r.replayed=false;});
  reject(x,ack,(r,s,b,p)=>{p.choice=0;});
  x.tick(6*DAY);x.change(2);
  const past=x.check(order);
  assert.equal(past.packet.science.days[0].status,'closed');
  reject(x,past,r=>{r.science.days[0].status='available';});
});

test('交卷核对本人每项选择、答题顺序和总分，错题说明不可缺少',t=>{
  const x=fixture(t);x.send('enroll');
  const result=x.play(1,4);
  assert.equal(result.packet.science.correct,4);
  for(const change of [
    s=>{s.correct=5;},s=>{s.submitted=3;},s=>{s.days[0].score=5;},
    s=>{s.days[0].review[4].correct=true;},s=>{s.days[0].review[4].why='';},
    s=>{s.days[0].review.reverse();},s=>{s.history[2].requestId=s.history[1].requestId;},
    s=>{s.history[1].at-=DAY;},s=>{s.qualified=true;},s=>{s.canClaim=true;}
  ])reject(x,result,r=>change(r.science));
});

test('达标周领到 10036 后手动换装，换站核单只接本人当前背包',t=>{
  const x=fixture(t);x.send('enroll');
  for(let i=1;i<=3;i++){if(i>1)x.tick(DAY);x.play(i,4);}
  const eligible=x.read().science;
  assert.ok(eligible.canClaim);assert.equal(eligible.correct,12);
  x.tick(5*DAY);x.change(20);
  const awarded=x.send('claim',0,{},eligible.week);
  assert.equal(awarded.packet.profile.outfit.hat,'default');
  reject(x,awarded,r=>{r.profile.inventory.caps=[];});
  reject(x,awarded,r=>{r.profile.inventory.caps.push(['10036','知道达人',0,'Infinity']);});
  reject(x,awarded,r=>{r.science.prize.itemId='10058';});
  reject(x,awarded,r=>{r.receipt.itemId='10058';});
  reject(x,awarded,r=>{r.profile.account='另一个玩家';});
  x.change(1);
  const checked=x.check(awarded.order);
  assert.equal(checked.packet.profile.server,1);
  reject(x,checked,r=>{r.profile.server=20;});
  x.tick(7*DAY);x.change(2);
  const older=x.check(awarded.order);
  assert.notEqual(older.packet.science.week,eligible.week);
  assert.equal(older.packet.science.prize.awardWeek,eligible.week);
});

test('车站、任务书和普通问答都有入口，五向帽沿用原背包并只加载本地素材',()=>{
  const scenes=legacy('local-scenes.js'),data=JSON.parse(legacy('scene-data.json'));
  assert.match(scenes,/SCENES\['1'\].ops.push\(\{op:'sign',id:'scienceDesk'/);
  assert.match(JSON.stringify(data),/"id":"scienceDesk","type":0,"label":"科普周"/);
  for(const path of ['local-game.js','local-missions.js','local-knowledge.js'])assert.match(legacy(path),/openScienceWeek/);
  assert.match(legacy('local-inventory.js'),/activityCaps\('canvas\/science-week',\{10036:62\}\)/);
  const caps=Array.from({length:5},(_,i)=>legacy('canvas/science-week/10036-'+i+'.svg'));
  assert.equal(new Set(caps).size,5);
  for(const cap of caps){
    assert.match(cap,/viewBox="0 0 124 96"/);
    assert.doesNotMatch(cap,/<(?:script|image|foreignObject)|href\s*=\s*["'](?:https?:|\/\/|data:)/i);
  }
});
