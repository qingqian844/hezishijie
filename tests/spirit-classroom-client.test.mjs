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
 return {document,api,root,anchor,read,result,reply,get,click,calls,updates,open,advance,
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
