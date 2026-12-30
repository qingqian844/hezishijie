import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import counter from './scene-counter.cjs';
import fixture from './tower-client-fixture.cjs';
import {createStore} from '../../server/store.mjs';

const source=f=>readFileSync(new URL('../../public/legacy/'+f,import.meta.url),'utf8');
const names=['牛刀小试','磨刀擦枪','越战越勇','坚甲利兵'];
const medal=n=>'challenge-friend-'+n;
const scene='meditationRoom',server=1;
function world(t){
 let serial=7208000,clock=Date.parse('2026-12-10T03:00:00Z');
 const actors=new Map(),store=createStore({filename:':memory:',now:()=>clock,accountNumber:()=>String(++serial),
  getLiveActor:(a,c)=>actors.get(a)?.sessionId===c?.sessionId?actors.get(a):null});
 t.after(()=>store.close());
 function player(name){
  const {account}=store.createUser({name,passwordHash:'scrypt$test-dojo-wall'}),ctx=store.createSession(account);
  const visit=(id,server=1)=>{
   store.savePosition(account,{scene:id,server,visitOwner:''});
   actors.set(account,{server,scene:id,sessionId:ctx.sessionId});
  };
  visit('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1},ctx);
  const act=b=>store.kuntaAction(account,b,ctx);
  act({action:'enroll',expectedRevision:0,requestId:randomUUID()});visit(scene);
  return {account,ctx,act,visit};
 }
 const a=player('青松'),b=player('竹影'),{account,ctx}=a;
 store.respondFriend(b.account,store.requestFriend(account,b.account).request.id,'accept');
 const profile=()=>store.getProfile(account),target={account,server,scene};
 const read=()=>store.getMedals(account,ctx),write=body=>store.medalsAction(account,structuredClone(body),ctx);
 const get=()=>store.getAchievements(account,ctx),submit=body=>store.achievementAction(account,structuredClone(body),ctx);
 function play(advance=true){
  const {day,venue}=store.getSparring(account,{target:b.account,tab:'friends'},ctx).visit;
  const result=a.act({action:'spar',mode:'challenge',day,server,target:b.account,opponent:b.account,
   opponentRevision:venue.kunta.revision,expectedRevision:store.getKunta(account,ctx).kunta.revision,requestId:randomUUID()});
  if(advance)clock+=86400000;
  return result;
 }
 function ready(){
  for(let i=1;i<=4;i++){
   play();
   write({action:'claim',id:medal(i),ticket:read().wall.ticket,requestId:randomUUID()});
  }
 }
 return {store,account,ctx,target,profile,read,write,get,submit,play,ready,act:a.act,peer:b,visit:a.visit};
}
function album(x,hash='#friends'){
 const {document,Element,Events}=fixture.dom();
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 for(const id of ['groups','leave','prize','status','orders','actions','guide','sheets']){
  const el=document.createElement(id==='leave'?'button':'div');el.id=id;document.body.append(el);
 }
 const win=new Events(),host=new Events(),calls=[],messages=[],adopted=[];
 let profile=x.profile();
 Object.assign(host,{BoxScenes:{current:scene},postMessage:m=>messages.push(structuredClone(m)),
  BoxAPI:{getProfile:()=>profile,adopt(p){adopted.push(p);profile=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,document,parent:host,crypto:{randomUUID},AbortController,location:{hash,origin:'https://local.test'},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source('canvas/achievements/achievements.js'),win);
 const el=id=>document.getElementById(id),last=()=>calls.at(-1);
 const find=name=>document.body.querySelectorAll('button').find(e=>e.textContent===name||e.getAttribute('aria-label')===name);
 function press(label){
  const b=find(label);assert.ok(b&&!b.disabled,label+' in '+document.body.textContent);b.onclick();return b;
 }
 async function reply(data=x.get()){
  assert.equal(last().options.adoptProfile,false);last().resolve(data);await fixture.settle();
 }
 return {el,find,press,reply,last,calls,messages,win,host,adopted};
}

export {source,names,medal,scene,world,album,counter,fixture};
