import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createStore} from '../server/store.mjs';
import {sceneActivity,activityApi} from './helpers/scene-activity.mjs';
import {solve} from './helpers/festival-solutions.mjs';
import counter from './helpers/scene-counter.cjs';

const guide=['month day','rice stick','bean date rice stir','leaf rice clover','friend home neighbor',
 'mushroom worm rice','guanzhong noodles topping','white date rice','tofu sun gold','other rice date','garlic vinegar lid jade'];
const lists=[{'粗糙糯米':5,'丫丫棍':10},{'粗糙糯米':5,'嫩树叶':7,'三叶草':8},{'粗糙糯米':7,'劣等香味菇':5,'幼毛虫':8},
 {'粗糙糯米':8,'红枣':5,'初级白水晶':6},{'粗糙糯米':10,'红枣':3,'劣等材料':6}];
const dates=p=>p.inventory.items.filter(row=>row[1]==='71000035').length;
function setup(t){
 const x=sceneActivity(t),{store:s,player}=x,p=player('枣花','newYearPlaza'),id=p.account,ctx=p.context;
 const read=()=>s.getLaba(id,ctx),book=()=>s.getFestival(id,ctx).festival;
 const cmd=(v=read().laba)=>({action:v.action,ticket:v.ticket,requestId:randomUUID(),selection:guide[v.seq].split(' ')});
 const send=(body=cmd())=>s.labaAction(id,body,ctx);
 const older=(j)=>solve(book().chapters[0].steps[j],0,j);
 const light=b=>s.festivalAction(id,b,ctx);
 return {...x,p,id,ctx,read,book,send,cmd,older,light};
}
test('食神奶奶 · 六步五道解锁清单，材料只在课内流转，前三步共得三颗红枣，重进后能核对',t=>{
 const x=setup(t),{p,id,read,cmd,send,book,older,light}=x,initial=p.profile();
 const orders=[],receipts=[];
 for(let seq=0;seq<11;seq++){
  const {laba:l}=read(),b=cmd();
  assert.equal(l.seq,seq);assert.equal(l.stamps.filter(s=>s.lit).length,Math.ceil(seq/2));
  assert.equal(l.action,seq%2?'unlock':'learn');
  assert.equal(l.picks,b.selection.length);
  if(seq%2){
   const costs=Object.fromEntries(l.basket.filter(r=>r.need).map(r=>[r.name,r.need]));
   assert.deepEqual(costs,lists[(seq-1)/2]);assert.ok(l.basket.every(r=>r.have>=r.need));
   if(seq===1){
    const bad=send({...b,requestId:randomUUID(),selection:['rice','date']});
    assert.equal(bad.receipt.correct,false);assert.deepEqual(bad.laba,l);
   }
  }
  const r=send(b);orders.push(b);receipts.push(r.receipt);
  assert.equal(r.receipt.changed,seq%2===0&&seq<5);
  assert.equal(r.receipt.correct,true);assert.equal(r.laba.seq,seq+1);
  assert.equal(dates(p.profile()),Math.min(3,Math.ceil((seq+1)/2)));
  assert.deepEqual(send(b).receipt,r.receipt);
  assert.throws(()=>send({...b,requestId:randomUUID()}),{code:'LABA_STALE'});
 }
 const final=read().laba;assert.equal(final.done,6);assert.equal(final.ticket,null);assert.equal(final.action,null);
 assert.ok(final.basket.every(r=>r.have===0&&r.need===0));
 assert.equal(book().hats[0].status,'ready');assert.ok(book().chapters[0].steps.every(s=>s.done));
 for(let j=0;j<3;j++)assert.equal(light(older(j)).receipt.changed,false);
 assert.deepEqual(p.profile().inventory.items,[...initial.inventory.items,...Array.from({length:3},()=>['红枣','71000035',3])]);
 assert.equal(p.profile().coins,initial.coins);
 const other=createStore({filename:x.filename,now:x.now,getLiveActor:(a,c)=>x.actors.get(a)?.sessionId===c.sessionId?x.actors.get(a):null});
 try{
  for(const [i,b] of orders.entries()){
   const r=other.labaAction(id,b,x.ctx);assert.equal(r.replayed,true);
   assert.deepEqual(r.receipt,receipts[i]);assert.deepEqual(r.laba,final);
  }
 }finally{other.close();}
});
test('食神奶奶 · 旧年货铺已领的日期标记和旧收据保留，交替走两种入口也只发一次',t=>{
 const {id,p,db,cmd,read,send,light,older,book}=setup(t);
 const first=older(0),old=light(first);assert.equal(dates(p.profile()),1);
 const prior=structuredClone(p.profile());
 assert.equal(read().laba.seq,0);assert.equal(read().laba.stamps[0].date,true);
 assert.deepEqual(p.profile(),prior);
 const a=cmd();assert.equal(send(a).receipt.changed,false);
 send();assert.equal(send().receipt.changed,true);assert.equal(dates(p.profile()),2);
 const third=older(2);light(third);assert.equal(book().hats[0].status,'ready');
 assert.equal(dates(p.profile()),3);
 const clear=p.profile();clear.inventory.items=clear.inventory.items.filter(r=>r[1]!=='71000035');
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(clear),id);
 for(let i=3;i<11;i++)assert.equal(send().receipt.changed,false);
 assert.equal(read().laba.done,6);assert.equal(dates(p.profile()),0);
 assert.deepEqual(light(first).receipt,old.receipt);assert.equal(send(a).replayed,true);assert.equal(dates(p.profile()),0);
});
test('食神奶奶 · 答错、换站、提前解锁、错误选项及重发不同内容都不改变进度',async t=>{
 const x=setup(t),{p,cmd,read,send,player}=x,q=player('小满','newYearPlaza');
 const req=await activityApi(t,x),path='laba/action',first=cmd();
 assert.equal((await req(null,'laba')).status,401);
 assert.equal((await req(p,'laba')).laba.seq,0);
 assert.equal((await req(p,path,first,'https://other.invalid')).status,403);
 assert.equal((await req(q,path,first)).status,409);
 p.visit('1');assert.throws(()=>read(),{code:'FESTIVAL_ROOM'});
 p.visit('newYearPlaza',20);assert.throws(()=>send(first),{code:'LABA_STALE'});
 p.visit('newYearPlaza');
 for(const extra of [{count:8},{selection:['day','day']},{selection:['month']},{selection:['rice','date']},
  {selection:[{},null]},{action:'skip'},{requestId:'old'},{ticket:[]},{reward:9}])
  assert.equal((await req(p,path,{...first,...extra})).status,400);
 assert.equal((await req(p,path,{...first,action:'unlock'})).status,409);
 const miss=await req(p,path,{...first,selection:['month','fifteen']});
 assert.equal(miss.receipt.correct,false);assert.equal(miss.laba.seq,0);
 const results=await Promise.all([req(p,path,first),req(p,path,first)]);
 assert.deepEqual(results.map(r=>r.replayed).sort(),[false,true]);assert.equal(dates(p.profile()),1);
 assert.throws(()=>send({...first,selection:['month','fifteen']}),{code:'LABA_CONFLICT'});
 send();const early=send({...cmd(),selection:['stir','bean','rice','date']});
 assert.equal(early.receipt.correct,false);assert.equal(read().laba.seq,2);
 assert.equal(dates(q.profile()),0);
});
test('食神奶奶 · 满包和课堂写入失败同时保留红枣资格、灯笼、材料和原步骤',t=>{
 const {db,id,read,send,p,cmd,book}=setup(t),old=p.profile(),order=cmd(),full=structuredClone(old);
 const set=db.prepare('UPDATE users SET profile=? WHERE account=?');
 full.inventory.items=Array.from({length:500},()=>['三叶草','71000011',3]);
 set.run(JSON.stringify(full),id);assert.throws(()=>send(order),{code:'LABA_FULL'});assert.equal(read().laba.seq,0);
 set.run(JSON.stringify(old),id);
 const stop=()=>db.exec("CREATE TRIGGER fail_laba BEFORE INSERT ON festival_laba BEGIN SELECT RAISE(ABORT,'laba-write');END;");
 const go=()=>db.exec('DROP TRIGGER fail_laba');
 stop();assert.throws(()=>send(order),/laba-write/);assert.deepEqual(p.profile(),old);assert.equal(read().laba.seq,0);
 assert.equal(book().chapters[0].steps[0].done,false);
 go();const after=send(order);stop();assert.throws(()=>send(),/laba-write/);assert.deepEqual(read().laba,after.laba);
 go();send();assert.equal(read().laba.seq,2);assert.equal(dates(p.profile()),1);
});

test('食神奶奶 · 新年特辑跳转不代选，原成绩和清单须通过核对，领取断线沿用原单',async t=>{
 const {p,store,id,ctx,read,send}=setup(t);
 const home=counter('festival','newYearPlaza','#special',{},p.profile());
 await home.reply(store.getFestival(id,ctx));home.btn('去上腊八课').click();
 assert.equal(home.messages[0].destination,'laba');assert.equal(home.messages[0].target.scene,'newYearPlaza');
 const ui=counter('laba','newYearPlaza','',{},p.profile());
 const fake=read();fake.laba.seq=3;await ui.reply(fake);assert.ok(ui.btn('刷新'));
 ui.btn('刷新').click();await ui.reply(read());
 const tap=s=>{const b=ui.btn(s);assert.ok(b&&!b.disabled,s);b.click();};
 assert.ok(ui.btn('交给奶奶').disabled);tap('腊月');tap('初八');tap('重选');assert.ok(ui.btn('交给奶奶').disabled);
 tap('腊月');tap('初八');tap('交给奶奶');const b=ui.requests.at(-1).body;
 assert.equal(ui.requests.at(-1).url,'/api/laba/action');
 const save=send(b),changed=structuredClone(save);changed.laba.basket[0].need=1;
 await ui.reply(changed);tap('核对收据');assert.equal(ui.requests.at(-1).body.requestId,b.requestId);
 const missing=structuredClone(save);missing.profile.inventory.items=[];await ui.reply(missing);assert.equal(ui.adopted.length,0);
 tap('核对收据');await ui.reply(send(b));assert.equal(ui.adopted.length,1);
 tap('第1步 什么是腊八节');tap('回到当前课');tap('粗糙糯米');tap('丫丫棍');tap('用材料解锁');
 await ui.reply(send(ui.requests.at(-1).body));assert.equal(ui.adopted.length,1);
 assert.ok(ui.btn('红豆'));tap('新年特辑');assert.equal(ui.messages[0].destination,'festival');
});
