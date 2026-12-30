import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import counter from './helpers/scene-counter.cjs';
import fixture from './helpers/tower-client-fixture.cjs';
import {createStore} from '../server/store.mjs';

const source=f=>readFileSync(new URL('../public/legacy/'+f,import.meta.url),'utf8');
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
  const visit=id=>{
   store.savePosition(account,{scene:id,server,visitOwner:''});
   actors.set(account,{server,scene:id,sessionId:ctx.sessionId});
  };
  visit('midao');store.yinweiMissionAction(account,{action:'guard',missionId:1},ctx);
  const act=b=>store.kuntaAction(account,b,ctx);
  act({action:'enroll',expectedRevision:0,requestId:randomUUID()});visit(scene);
  return {account,ctx,act};
 }
 const a=player('青松'),b=player('竹影'),{account,ctx}=a;
 store.respondFriend(b.account,store.requestFriend(account,b.account).request.id,'accept');
 const profile=()=>store.getProfile(account),target={account,server,scene};
 const read=()=>store.getMedals(account,ctx),write=body=>store.medalsAction(account,structuredClone(body),ctx);
 const get=()=>store.getAchievements(account,ctx),submit=body=>store.achievementAction(account,structuredClone(body),ctx);
 function play(){
  const {day,venue}=store.getSparring(account,{target:b.account,tab:'friends'},ctx).visit;
  const result=a.act({action:'spar',mode:'challenge',day,server,target:b.account,opponent:b.account,
   opponentRevision:venue.kunta.revision,expectedRevision:store.getKunta(account,ctx).kunta.revision,requestId:randomUUID()});
  clock+=86400000;return result;
 }
 function ready(){
  for(let i=1;i<=4;i++){
   play();
   write({action:'claim',id:medal(i),ticket:read().wall.ticket,requestId:randomUUID()});
  }
 }
 return {store,account,ctx,target,profile,read,write,get,submit,play,ready,act:a.act,peer:b};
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

test('好友页点拜访发起普通切磋，战报不冒认勋章，比赛与组合分别查询',async t=>{
 const x=world(t),{account,ctx,store}=x;
 const e=fixture.setup({script:'canvas/yinwei/sparring.js',appId:'sparring',account,
  scene,profilePatch:x.profile(),search:'?tab=friends',motion:true});
 e.host.BoxAPI.adopt=p=>e.update(p);
 const last=()=>e.requests.at(-1);
 const ack=async()=>{
  const q=last(),options=Object.fromEntries(new URL(q.url,'http://local.test').searchParams);
  const data=q.options.body?x.act(structuredClone(q.options.body)):
   store.getSparring(account,{...options,page:Number(options.page)},ctx);
  e.ack(q,data);await fixture.settle();
 };
 assert.match(last().url,/tab=friends/);await ack();
 assert.ok(e.button('挑战好友勋章'));assert.ok(e.button('联机 PK'));
 e.button('拜访 竹影 Lv1 的道场').click();await ack();
 e.button('挑战').click();const start=e.button('战斗');start.click();start.click();
 assert.equal(last().options.body.mode,'challenge');await ack();
 e.tick(160000);assert.equal(last().options.body.action,'sparCollect');await ack();
 assert.equal(e.app.dataset.view,'result');
 const n=e.requests.length;e.button('查好友勋章').click();
 assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'challenge-wall',destination:'challenge',target:x.target});
 assert.equal(e.requests.length,n);
 assert.equal(x.get().achievements.challenge.needs[0].count,1);
 assert.equal(store.getAchievements(x.peer.account,x.peer.ctx).achievements.challenge.needs[0].count,0);
});

test('荣誉墙 · 从试炼切换到挑战，跨日四战，按任意顺序领章后单独佩戴和摘下',async t=>{
 const x=world(t),w=counter('medals',scene,'#trial',{},x.profile());
 await w.reply(x.read());w.btn('挑战好友').click();
 assert.equal(w.byId('title').textContent,'隐卫挑战 · 挑战好友');
 assert.ok(!w.btn('领取牛刀小试勋章'));assert.ok(w.btn('去切磋 · 坚甲利兵'));
 for(let n=1;n<=4;n++){
  x.play();w.btn('刷新进度').click();await w.reply(x.read());
  for(const [i,name] of names.entries())assert.equal(!!w.btn('领取'+name+'勋章'),i<n);
 }
 for(const n of [4,1,3,2]){
  const button=w.btn('领取'+names[n-1]+'勋章'),count=w.requests.length;
  button.click();button.click();assert.equal(w.requests.length,count+1);
  const {body}=w.requests.at(-1);assert.equal(body.id,medal(n));assert.equal(body.action,'claim');
  const result=x.write(body);
  if(n===3){
   w.pending.shift().reject(Error('断线'));await fixture.settle();
   w.btn('核对收据').click();assert.deepEqual(w.requests.at(-1).body,body);
   const replay=x.write(body);assert.equal(replay.replayed,true);await w.reply(replay);
  }else await w.reply(result);
  assert.ok(w.btn('佩戴'+names[n-1]+'勋章'));
 }
 assert.equal(x.read().wall.worn,'');
 for(const method of ['佩戴','摘下']){
  w.btn(method+'越战越勇勋章').click();await w.reply(x.write(w.requests.at(-1).body));
  assert.equal(x.read().wall.worn,method==='佩戴'?medal(3):'');
 }
 assert.equal(x.get().achievements.challenge.ready,true);
 assert.equal(x.get().achievements.challenge.receipt,undefined);
 w.btn('成就达人').click();
 assert.deepEqual(structuredClone(w.messages),[{type:'box-world:journey-go',rule:'medals',target:x.target,destination:'friend-collect'}]);
});

test('组合 · 保留原五组，从未解锁勋章去切磋，从达标勋章去领。旧版也能看原组合',async t=>{
 const x=world(t),a=album(x,'');await a.reply();
 assert.equal(a.el('groups').children.length,5);a.press('隐卫挑战');assert.equal(a.el('groups').children.length,2);a.press('查看挑战好友组合');
 assert.ok(!a.find('组合领奖'));assert.match(a.el('guide').textContent,/本机/);
 a.press('牛刀小试 · 去切磋 · 0/1');assert.equal(a.messages[0].destination,'friend-spar');
 x.play();const b=album(x);await b.reply();
 b.press('牛刀小试 · 去领章');assert.equal(b.messages[0].destination,'challenge');
 const old=album(x),data=x.get();delete data.achievements.challenge;await old.reply(data);
 assert.equal(old.el('groups').children.length,5);assert.match(old.el('status').textContent,/本版暂无/);
 old.press('查看英雄套装组合');assert.match(old.el('prize').textContent,/英雄套装/);
 const w=counter('medals',scene,'#challenge',{},x.profile()),list=x.read();
 list.wall.rows=list.wall.rows.filter(m=>m.source!=='challenge');
 await w.reply(list);assert.ok(w.btn('小游戏勋章'));assert.ok(!w.btn('成就达人'));
 w.btn('隐卫试炼勋章').click();assert.ok(!w.btn('挑战好友'));
});

test('组合 · 二次确认前可取消，提交失联只查原单，换回试炼及反复打开不再领',async t=>{
 const x=world(t);x.ready();
 const a=album(x);await a.reply();
 assert.match(a.el('prize').textContent,/沙葫芦 × 10.*150.*苦石莲 × 5/);
 a.press('组合领奖');assert.ok(a.find('隐卫试炼').disabled);
 a.win.emit('keydown',{key:'Escape'});assert.equal(a.calls.length,1);
 a.press('组合领奖');a.press('再想想');assert.equal(a.calls.length,1);
 a.press('组合领奖');assert.match(a.el('status').textContent,/10.*150.*5/);
 const old=a.press('确认领取');old.onclick();assert.equal(a.calls.length,2);
 const post=a.last(),{body}=post.options;assert.equal(body.id,'friends');
 const settled=x.submit(body);post.reject(Error('断线'));await fixture.settle();
 assert.equal(a.adopted.length,0);a.press('核对记录');assert.equal(a.last().options.body,undefined);
 await a.reply();assert.match(a.el('status').textContent,/核对原单/);
 assert.equal(a.adopted.length,1);assert.equal(a.el('orders').textContent,'密令 '+settled.receipt.after);
 assert.ok(!a.find('组合领奖'));assert.ok(a.find('隐卫背包'));assert.ok(a.find('去道场'));
 a.press('隐卫试炼');a.press('查看英雄套装组合');a.press('隐卫挑战');assert.match(a.el('status').textContent,/8 级.*30 精力/);
 const reopen=album(x);await reopen.reply();assert.ok(!reopen.find('组合领奖'));
 assert.equal(reopen.calls.length,1);assert.equal(x.get().achievements.challenge.receipt.requestId,body.requestId);
});

test('新四章要同进度、同编号，组合奖不认错量或伪装回执，迟到的响应不跨站入页',async t=>{
 const x=world(t);x.ready();
 for(const alter of [
  row=>row.required=1,row=>row.count=3,row=>row.eligible=false,row=>row.owned=false,
  row=>row.name='伪章',row=>row.id='challenge-friend-5',row=>row.source='trial'
 ]){
  const d=x.read(),u=counter('medals',scene,'#challenge',{},x.profile());
  alter(d.wall.rows.find(m=>m.id===medal(3)));await u.reply(d);
  assert.ok(u.btn('刷新'));assert.ok(!u.btn('成就达人'));assert.equal(u.adopted.length,0);
 }
 for(const alter of [
  g=>g.reward.amount=1,g=>g.reward.tonicId='60040008',g=>g.reward.orders=100,
  g=>g.needs.pop(),g=>g.needs[2].count=3,g=>g.ticket=null,g=>g.ready=false
 ]){
  const ui=album(x),d=x.get();alter(d.achievements.challenge);await ui.reply(d);
  assert.ok(ui.find('重新读取'));assert.ok(!ui.find('组合领奖'));
 }
 const ui=album(x);await ui.reply();ui.press('组合领奖');ui.press('确认领取');
 const result=x.submit(ui.last().options.body);result.profile.inventory.items.pop();await ui.reply(result);
 assert.equal(ui.adopted.length,0);assert.ok(ui.find('核对记录'));assert.ok(!ui.find('组合领奖'));
 ui.press('核对记录');assert.equal(ui.last().options.body,undefined);
 ui.host.BoxAPI.getProfile=()=>({...x.profile(),server:3});
 ui.host.emit('box:profile');await ui.reply();assert.equal(ui.adopted.length,0);
 assert.equal(ui.messages.at(-1).type,'box-world-close-game');
});

test('首次领取核对本组五份苦石莲与密令增量，回看不要求耗材还在，头像与公开名片使用自绘文字章',async t=>{
 const x=world(t);x.ready();
 const a=album(x);await a.reply();a.press('组合领奖');a.press('确认领取');
 const result=x.submit(a.last().options.body);await a.reply(result);
 assert.equal(a.adopted.length,1);assert.match(a.el('status').textContent,/领取成功/);
 assert.match(a.el('prize').textContent,new RegExp(result.receipt.before+' → '+result.receipt.after));
 const d=x.get();d.profile.inventory.items.splice(-5);
 const b=album(x);await b.reply(d);assert.ok(b.find('去道场'));assert.ok(!b.find('组合领奖'));
 for(const f of ['local-game.js','local-social.js','local-online.js'])assert.ok(source(f).includes('challenge-friend-[1-4]'));
 const css=source('local-backpack.css');
 for(let i=1;i<=4;i++){
  const id=medal(i),icon='canvas/medals/'+id+'.svg';
  assert.ok(css.includes('[data-medal="'+id+'"]{--medal-icon:url("'+icon+'")}'));
  assert.ok(source(icon).includes(names[i-1]+'勋章 · 本机图样'));
 }
});
