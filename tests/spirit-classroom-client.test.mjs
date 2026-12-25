import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

const {dom,settle}=fixture;
const source=readFileSync(new URL('../public/legacy/local-spirit-classroom.js',import.meta.url),'utf8');
function ui(t){
 const x=sceneActivity(t),{actors,store,db}=x;
 const a=x.player('小橙','home'),{account,context}=a;
 actors.set(account,{account,scene:'spiritRoom',server:1,owner:account,sessionId:context.sessionId});
 store.savePosition(account,{scene:'spiritRoom',visitOwner:account,server:1});
 const {egg}=store.chooseStarterEgg(account,'numbMonkey');
 store.spiritAction(account,{action:'instantHatch',eggId:egg.eggId},context);
 // E1's grown monkey has its own historic portrait directory.
 const p=a.profile();p.inventory.spirits[0].evolution=1;p.inventory.spirits[0].xp=400;
 db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(p),account);
 store.getSpirits(account);
 const {document,Element,Events}=dom(),root=new Events(),calls=[],updates=[];
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 Element.prototype.focus=function(){document.activeElement=this;};
 const anchor=document.createElement('button');document.body.append(anchor);anchor.focus();
 let owner=account,profile=a.profile(),timer=null;
 Object.assign(root,{window:root,document,crypto:{randomUUID},AbortController,performance:{now:x.now},
  BoxSocial:{ownerForScene:()=>owner},BoxScenes:{current:'spiritRoom'},
  setInterval:f=>{timer=f;return 1;},clearInterval:()=>{timer=null;},
  BoxAPI:{getProfile:()=>profile,adopt:p=>{updates.push(p);profile=p;},
   request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,root);
 const api=root.BoxClassroom,read=()=>store.getSpiritClassroom(account,context);
 const result=()=>store.spiritClassroomAction(account,calls.at(-1).options.body,context);
 const get=selector=>document.querySelector(selector);
 const click=s=>{const b=get(s);assert.ok(b&&!b.disabled&&!b.hidden,s);b.click();return b;};
 const reply=async(value=read())=>{calls.at(-1).resolve(value);await settle();};
 const open=async()=>{assert.equal(api.open(),true);await reply();};
 const advance=ms=>{x.tick(ms);timer?.();};
 function neighbor(){
  const b=x.player('同学','home'),id=b.account;
  actors.set(id,{account:id,scene:'spiritRoom',server:1,owner:id,sessionId:b.context.sessionId});
  store.savePosition(id,{scene:'spiritRoom',visitOwner:id,server:1});
  const {egg}=store.chooseStarterEgg(id,'seedBaby');
  const {hatched}=store.spiritAction(id,{action:'instantHatch',eggId:egg.eggId},b.context);
  store.spiritClassroomAction(id,{action:'takeSeat',requestId:randomUUID(),version:1,confirmed:true,server:1,
    instanceId:hatched.instanceId,expectedXp:0,opensAt:x.now(),subject:'primary',room:1,desk:1,stance:'attack'},b.context);
 }
 return {document,api,root,anchor,read,result,reply,get,click,calls,updates,open,advance,neighbor,
  owner:v=>owner=v,timer:()=>timer};
}
test('关门只读，开门重读，进化头像、取消、三页讲义和练习不额外记分',async t=>{
 const e=ui(t),{get,click,calls}=e;await e.open();
 assert.equal(get('.class-start').disabled,true);assert.match(get('.class-icon').src,/episode1\/cool-monkey/);
 e.advance(3600000);assert.equal(calls.length,2);await e.reply();
 click('.class-start');assert.equal(get('.class-start').disabled,true);
 click('.class-back');assert.equal(calls.length,2);
 click('.class-start');const yes=click('.class-submit');yes.click();assert.equal(calls.length,3);
 await e.reply(e.result());
 assert.equal(get('.class-collect').disabled,true);assert.match(get('.class-lesson').textContent,/整理/);
 e.advance(8500);assert.match(get('.class-lesson').textContent,/小星星/);
 click('.class-quiz');click('.class-answer');assert.match(get('.class-feedback').textContent,/再想想/);
 assert.equal(calls.length,3);assert.equal(e.read().classroom.credits,0);
 click('.class-leave');e.advance(21500);
 assert.equal(get('.class-decision'),null);assert.equal(get('.class-leave').disabled,true);
 click('.class-collect');assert.equal(calls.length,4);await e.reply(e.result());
 assert.equal(e.read().classroom.credits,10);assert.match(get('.class-status').textContent,/经验 \+10/);
 e.api.close();assert.equal(e.timer(),null);assert.equal(e.document.activeElement,e.anchor);
});

test('失去结课响应后仅查收原编号，不对错误的学分、课时或精灵显示成功',async t=>{
 const e=ui(t),{get,click,calls,advance}=e;advance(3600000);await e.open();
 click('.class-start');click('.class-submit');await e.reply(e.result());advance(30000);
 click('.class-collect');const ok=e.result(),last=calls.at(-1);
 last.reject(new Error('lost'));await settle();
 assert.equal(get('.class-retry').textContent,'查收原回执');assert.equal(e.updates.length,2);
 for(const patch of [r=>r.receipt.earned++,r=>r.classroom.credits++,r=>r.classroom.students[0].instanceId='bad',
    r=>r.receipt.lesson.readyAt--,r=>r.receipt.requestId=randomUUID()]){
  click('.class-retry');assert.deepEqual(calls.at(-1).options.body,last.options.body);
  const bad=structuredClone(ok);patch(bad);await e.reply(bad);
  assert.equal(get('.class-status'),null);assert.equal(e.updates.length,2);
 }
 click('.class-retry');await e.reply(e.result());
 assert.match(get('.class-status').textContent,/原回执/);
 assert.equal(e.read().classroom.completed,1);assert.equal(e.updates.at(-1).inventory.spirits[0].xp,410);
});

test('访问别人小屋不能开课，切换房间后旧响应不更新、不重开',async t=>{
 const e=ui(t),{api,calls,owner,root}=e;const person=e.read().profile.account;
 owner('guest');assert.equal(api.open(),false);owner(person);api.open();
 const initial=e.read();root.emit('box:scenechanged');
 assert.equal(calls[0].options.signal.aborted,true);await e.reply(initial);assert.equal(api.visible,false);
 assert.equal(e.updates.length,0);await e.open();owner('guest');root.emit('box:profile');assert.equal(api.visible,false);
});


test('抽奖前显示数量和本地概率，取消不扣费，断线按原单核对一次并直达蛋托盘或道具',async t=>{
 const e=ui(t),{get,click,calls,advance,root}=e;
 advance(3600000);await e.open();
 click('.class-raffle');assert.equal(get('.class-draw').disabled,true);
 assert.equal(get('.class-shelf').children.length,8);assert.match(get('.class-prizes').textContent,/12\.5%/);
 assert.equal(get('.class-goto'),null);click('.class-raffle');
 for(let i=0;i<10;i++){
  click('.class-start');click('.class-submit');await e.reply(e.result());
  assert.equal(get('.class-raffle'),null);
  advance(30000);click('.class-collect');await e.reply(e.result());
 }
 const count=calls.length,adopted=e.updates.length;
 click('.class-raffle');click('.class-draw');assert.match(get('.class-decision').textContent,/剩余 0 学分/);
 click('.class-back');assert.equal(calls.length,count);assert.equal(e.read().classroom.credits,100);
 click('.class-draw');const button=click('.class-submit');button.click();assert.equal(calls.length,count+1);
 const saved=e.result(),last=calls.at(-1);
 last.reject(new Error('offline'));await settle();assert.equal(get('.class-retry').textContent,'查收原回执');
 for(const change of [r=>r.receipt.prize.quantity++,r=>r.receipt.cost=0,r=>r.receipt.before++,
    r=>r.receipt.requestId=randomUUID(),r=>r.classroom.raffle.available++,r=>r.classroom.raffle.prizes.pop(),
    r=>r.classroom.raffle.last.number++,r=>r.classroom.credits++]){
  click('.class-retry');assert.deepEqual(calls.at(-1).options.body,last.options.body);
  const copy=structuredClone(saved);change(copy);await e.reply(copy);
  assert.equal(get('.class-status'),null);assert.equal(e.updates.length,adopted);
 }
 click('.class-retry');await e.reply(e.result());
 assert.match(get('.class-status').textContent,/原回执/);assert.equal(get('.class-draw').disabled,true);
 assert.equal(e.read().classroom.raffle.draws,1);assert.equal(e.read().classroom.credits,0);
 click('.class-raffle');assert.match(get('.class-status').textContent,/经验/);click('.class-raffle');
 const p=saved.receipt.prize;
 let destination=null;
 root.BoxCompanions={openIncubator:(load,id)=>destination=['egg',load,id],openMedicines:id=>destination=['medicine',true,id]};
 click('.class-goto');assert.equal(e.api.visible,false);assert.deepEqual(destination,[p.kind,true,p.id]);
});
test('不接受缺少学分记录、重复奖品或虚构中签结果的课表',async t=>{
 const e=ui(t);
 for(const change of [q=>q.cost=0,q=>q.prizes[0]=q.prizes[1],q=>q.last={number:1},q=>q.available=4]){
  e.api.open();const data=structuredClone(e.read());change(data.classroom.raffle);await e.reply(data);
  assert.equal(e.get('.class-raffle'),null);assert.equal(e.updates.length,0);e.api.close();
 }
});

test('同班上课 · 选班和退课确认可取消，五分钟后收课，丢包只核对原单',async t=>{
 const e=ui(t),{click,calls,get,advance}=e;
 advance(3600000);await e.open();
 click('.class-group');await e.reply();
 assert.equal(get('.school-seats').children.length,6);
 assert.match(get('.school-student img').src,/episode1\/cool-monkey/);
 click('.school-chair');const stale=get('.class-submit');click('.class-back');stale.click();
 assert.equal(calls.length,2);
 click('.school-chair');const take=click('.class-submit');take.click();
 const entry=calls.at(-1).options.body;
 assert.equal(entry.action,'takeSeat');assert.equal(entry.stance,'attack');assert.equal(calls.length,3);
 await e.reply(e.result());assert.match(get('.school-chair').textContent,/我的/);
 click('.school-student');assert.match(get('.class-decision').textContent,/退课/);
 advance(300000);await e.reply();
 assert.equal(get('.class-decision'),null);
 assert.match(get('.school-student').textContent,/下课/);
 click('.school-student');click('.class-submit');
 const ok=e.result(),order=calls.at(-1);assert.equal(order.options.body.action,'finishSeat');
 order.reject(new Error('lost'));await settle();
 for(const patch of [r=>r.receipt.earned++,r=>r.classroom.credits++,r=>r.receipt.lesson.room++,
   r=>r.receipt.lesson.protectedUntil++,r=>r.classroom.students[0].xp++,
   r=>r.classroom.group.courses[0].duration++,r=>r.receipt.lesson.instanceId='other']){
  click('.class-retry');assert.deepEqual(calls.at(-1).options.body,order.options.body);
  const bad=structuredClone(ok);patch(bad);await e.reply(bad);
  assert.ok(get('.class-retry'));assert.equal(get('.class-credit'),null);
 }
 click('.class-retry');await e.reply(e.result());
 assert.match(get('.class-credit').textContent,/25/);assert.match(get('.class-status').textContent,/原回执/);
 assert.equal(e.read().classroom.completed,1);assert.equal(e.updates.at(-1).inventory.spirits[0].xp,450);
 click('.class-group');assert.equal(get('.school-room'),null);assert.ok(get('.class-start'));
});

test('同班上课 · 保护倒计时、争座回放、离开时丢弃迟到的座位列表',async t=>{
 const e=ui(t),{click,advance,calls,get,root}=e;
 advance(3600000);e.neighbor();await e.open();
 click('.class-group');await e.reply();assert.equal(get('.school-chair').disabled,true);
 assert.match(get('.school-chair').textContent,/保护/);
 advance(119999);await e.reply();assert.equal(get('.school-chair').disabled,true);
 advance(1);assert.equal(get('.school-chair').disabled,false);
 click('.school-chair');assert.match(get('.class-decision').textContent,/挑战/);
 click('.class-submit');const q=calls.at(-1);
 assert.equal(q.options.body.action,'challengeSeat');assert.ok(q.options.body.occupant);
 const ok=e.result();assert.equal(ok.receipt.match.winner,0);
 const wrong=structuredClone(ok);wrong.receipt.match.winner=1;await e.reply(wrong);
 assert.equal(get('.school-arena'),null);
 click('.class-retry');await e.reply(e.result());assert.ok(get('.school-arena'));
 assert.doesNotMatch(get('.class-status').textContent,/赢得/);
 advance(25000);assert.match(get('.school-arena h3').textContent,/挑战成功/);
 click('.school-return');await e.reply();assert.match(get('.school-chair').textContent,/我的/);
 const n=e.updates.length;advance(7000);const response=e.read();
 assert.equal(calls.at(-1).options.method,'GET');root.emit('box:scenechanged');
 await e.reply(response);assert.equal(e.updates.length,n);assert.equal(e.api.visible,false);
});
