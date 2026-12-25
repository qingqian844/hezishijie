import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';
import {sceneActivity} from './helpers/scene-activity.mjs';

const {dom,settle}=fixture;
const source=readFileSync(new URL('../public/legacy/local-spirit-gym.js',import.meta.url),'utf8');
function ui(t,items=0){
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
 if(items){
  const state=JSON.parse(db.prepare('SELECT data FROM spirit_state WHERE account=?').get(account).data);
  state.gymItems={quantity:items,lastDrop:{source:'treasure',id:randomUUID(),at:x.now(),before:items-1,after:items}};
  db.prepare('UPDATE spirit_state SET data=? WHERE account=?').run(JSON.stringify(state),account);
 }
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
 const api=root.BoxSpiritGym,read=()=>store.getSpiritGym(account,context);
 const result=()=>store.spiritGymAction(account,calls.at(-1).options.body,context);
 const get=selector=>document.querySelector(selector);
 const click=s=>{const b=get(s);assert.ok(b&&!b.disabled&&!b.hidden,s);b.click();return b;};
 const reply=async(value=read())=>{calls.at(-1).resolve(value);await settle();};
 const open=async()=>{assert.equal(api.open(),true);await settle();await reply();};
 const advance=ms=>{x.tick(ms);timer?.();};
 const begin=()=>{click('.gym-pet');click('.gym-train');click('.gym-start');};
 return {api,root,open,click,read,result,reply,get,advance,calls,updates,begin,anchor,owner:v=>owner=v};
}

test('从哑铃选精灵、查看时长及取消只有读取，收据按坐垫更新，掉线查回同一笔',async t=>{
 const e=ui(t),{get,click,calls,updates}=e;await e.open();
 assert.match(get('.gym-art').src,/episode1\/cool-monkey/);
 e.begin();assert.match(get('.gym-confirm').textContent,/10 分钟.*50 经验/);
 click('.gym-back');assert.equal(calls.length,1);assert.equal(updates.length,1);
 click('.gym-start');click('.gym-ok');
 const req=calls.at(-1).options.body,paid=e.result();
 assert.equal(req.action,'start');assert.equal(req.minutes,10);
 assert.equal(calls.at(-1).options.adoptProfile,false);
 assert.equal(req.following,paid.receipt.workout.instanceId===updates[0].spiritInstance);
 calls.at(-1).reject(Error('offline'));await settle();
 assert.ok(get('.gym-retry'));assert.equal(updates.length,1);
 click('.gym-retry');assert.deepEqual(calls.at(-1).options.body,req);
 await e.reply(e.result());assert.match(get('.gym-status').textContent,/原回执/);
 assert.equal(get('.gym-clock').textContent,'00:10:00');
 click('.gym-settle');assert.match(get('.gym-confirm').textContent,/0 经验/);click('.gym-back');
 e.advance(600000);click('.gym-read');await settle();await e.reply();
 assert.equal(get('.gym-clock').textContent,'已完成');
 click('.gym-settle');click('.gym-ok');await e.reply(e.result());
 assert.match(get('.gym-status').textContent,/经验 \+50/);
 assert.equal(updates.at(-1).inventory.spirits[0].xp,450);assert.equal(calls.length,5);
 click('.gym-close');assert.equal(e.api.visible,false);
});

test('离开场景、切为访客和关窗都丢弃迟回的锻炼结果',async t=>{
 const e=ui(t);await e.open();e.begin();e.click('.gym-ok');
 const paid=e.result(),pending=e.calls.at(-1);
 e.owner('1234567');e.advance(5);
 assert.ok(pending.options.signal.aborted);assert.equal(e.api.visible,false);
 await e.reply(paid);assert.equal(e.updates.length,1);assert.equal(e.api.open(),false);
 e.owner(paid.profile.account);await e.open();assert.ok(e.get('.gym-clock'));
 e.click('.gym-read');await settle();e.click('.gym-close');await e.reply();
 assert.equal(e.api.visible,false);assert.equal(e.updates.length,2);
});

test('档案、计划、精灵和订单任一处不符都不展示成功',async t=>{
 const e=ui(t);await e.open();e.begin();e.click('.gym-ok');const real=e.result();
 for(const change of [
  x=>x.gym.plans[0].xp++,x=>x.profile.account='123',x=>x.gym.limit=6,
  x=>x.gym.pets[0].image='http://invalid.test/p.png',x=>x.gym.active[0].startedAt++,
  x=>x.gym.active.push(x.gym.active[0]),x=>x.receipt.earned++,x=>x.receipt.requestId=randomUUID(),
  x=>x.receipt.workout.slot=2,x=>x.receipt.workout.before++,
  x=>x.gym.active[0].instanceId='another',x=>x.gym.pets[0].preferred=true
 ]){
  const r=structuredClone(real);change(r);await e.reply(r);
  assert.equal(e.updates.length,1);assert.equal(e.get('.gym-status'),null);e.click('.gym-retry');
 }
 await e.reply(e.result());assert.equal(e.updates.length,2);assert.ok(e.get('.gym-clock'));
});

test('锻炼加速须确认，库存、次数或新时间不一致均不采纳，重试复用原单',async t=>{
 const e=ui(t,1);await e.open();e.begin();e.click('.gym-ok');
 await e.reply(e.result());assert.match(e.get('.gym-boost-row').textContent,/× 1/);
 e.click('.gym-boost');assert.match(e.get('.gym-confirm').textContent,/00:02:00/);
 e.click('.gym-back');assert.equal(e.read().gym.items.quantity,1);
 e.click('.gym-boost');e.click('.gym-ok');const original=e.calls.at(-1).options.body;
 const real=e.result();
 for(const change of [
  r=>r.gym.items.quantity=1,r=>r.receipt.item.saved=1,r=>r.receipt.workout.uses=3,
  r=>r.gym.active[0].readyAt--,r=>r.gym.last.workout.workoutId=randomUUID(),r=>r.gym.active[0].lastBoostAt++
 ]){
  const bad=structuredClone(real);change(bad);await e.reply(bad);
  assert.equal(e.updates.length,2);assert.ok(e.get('.gym-retry'));
  e.click('.gym-retry');assert.deepEqual(e.calls.at(-1).options.body,original);
 }
 await e.reply(e.result());
 assert.equal(e.updates.length,3);assert.equal(e.get('.gym-clock').textContent,'00:08:00');
 assert.match(e.get('.gym-status').textContent,/原回执/);assert.equal(e.get('.gym-boost').disabled,true);
 assert.equal(e.read().gym.items.quantity,0);
});
