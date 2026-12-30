import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {world,scene,counter,album,medal,source,fixture} from './helpers/challenge-friends.mjs';

const names=['渐露锋芒','十战十胜','兵强马壮','精锐之师'];
const palm='local:big-palm',tonic='60040010';
const third=x=>album(x,'#friends3');
const wall=x=>counter('medals',scene,'#challenge3',{},x.profile());
const claim=(x,n)=>x.write({action:'claim',id:medal(n),ticket:x.read().wall.ticket,requestId:randomUUID()});
const stock=(p,id)=>p.inventory.items.filter(r=>r[1]===id).length;
function twelve(t){
 const x=world(t);
 for(let n=1;n<=12;n++){x.play(n<12);if(n>8)claim(x,n);}
 return x;
}
async function confirm(x){
 const a=third(x);await a.reply();
 a.press('组合领奖');assert.match(a.el('status').textContent,/10 件本机纪念物大手巴掌.*150.*5 份金银花.*15 个/);
 assert.ok(a.find('查看挑战好友组合').disabled);assert.ok(a.find('查看挑战好友第二组组合').disabled);
 const yes=a.press('确认领取');yes.onclick();assert.equal(a.calls.length,2);
 const cmd=a.last().options.body;
 assert.deepEqual(structuredClone(cmd),{action:'collect',id:'friends3',scene,server:1,confirmed:true,
  requestId:cmd.requestId,ticket:x.get().achievements.challengeMore[1].ticket});
 return {a,cmd};
}

test('战绩入口 · 前八章完整后优先看到第三组，第 9 场已解锁一枚，不把十战十胜写成连胜条件',async t=>{
 const x=world(t);x.ready();
 for(let i=5;i<=8;i++){x.play();claim(x,i);}
 x.play();
 const r=fixture.setup({account:x.account,profilePatch:x.profile(),scene,appId:'records',script:'canvas/yinwei/records.js',search:''});
 r.ack(r.requests[0],x.store.getKuntaRecords(x.account,{tab:'history',page:1,direction:'all'}));await fixture.settle();
 r.button('查好友勋章').click();assert.equal(r.messages.at(-1).data.destination,'challenge');
 const w=counter('medals',scene,'#challenge',{},x.profile());await w.reply(x.read());
 assert.equal(w.btn('第 3 组').attrs['aria-pressed'],'true');
 assert.match(w.byId('hint').textContent,/本机图样与门槛.*9 至 12.*无需连胜/);
 assert.ok(w.btn('领取渐露锋芒勋章'));assert.ok(w.btn('去切磋 · 十战十胜'));
 w.btn('第 2 组').click();assert.ok(w.btn('佩戴好战之徒勋章'));
 w.btn('第 1 组').click();assert.ok(w.btn('佩戴坚甲利兵勋章'));
 w.btn('第 3 组').click();w.btn('去切磋 · 精锐之师').click();assert.equal(w.messages[0].destination,'friend-spar');
 const a=third(x);await a.reply();
 assert.match(a.el('groups').className,/stacked/);assert.match(a.el('guide').textContent,/本机门槛.*9 至 12/);
 a.press('渐露锋芒 · 去领章');assert.equal(a.messages[0].destination,'challenge3');
 const b=third(x);await b.reply();b.press('精锐之师 · 去切磋 · 9/12');assert.equal(b.messages[0].destination,'friend-spar');
});

test('不要求先领前两组，依次达标、乱序手动领，第二位数的编号可以核单、戴和摘',async t=>{
 const x=world(t),w=wall(x);
 for(let n=1;n<=8;n++)x.play();await w.reply(x.read());
 for(let n=9;n<=12;n++){
  x.play();w.btn('刷新进度').click();await w.reply(x.read());
  names.forEach((name,i)=>assert.equal(!!w.btn('领取'+name+'勋章'),n>=i+9));
 }
 for(const n of [12,10,9,11]){
  const b=w.btn('领取'+names[n-9]+'勋章'),count=w.requests.length;
  b.click();b.click();assert.equal(w.requests.length,count+1);
  const cmd=w.requests.at(-1).body;assert.equal(cmd.id,medal(n));
  let result=x.write(cmd);
  if(n===10){
   w.pending.shift().reject(Error('断线'));await fixture.settle();
   w.btn('核对收据').click();assert.deepEqual(w.requests.at(-1).body,cmd);
   result=x.write(cmd);assert.equal(result.replayed,true);
  }
  await w.reply(result);assert.ok(w.btn('佩戴'+names[n-9]+'勋章'));
 }
 assert.equal(x.read().wall.worn,'');
 for(const action of ['佩戴','摘下']){
  w.btn(action+'十战十胜勋章').click();await w.reply(x.write(w.requests.at(-1).body));
  assert.equal(x.read().wall.worn,action==='佩戴'?medal(10):'');
 }
 const v=x.get().achievements;
 assert.deepEqual([v.challenge,...v.challengeMore].map(r=>[r.ready,r.needs[0].count]),[[false,4],[false,8],[true,12],[false,12]]);
 w.btn('成就达人').click();assert.equal(w.messages[0].destination,'friend-collect3');
});

test('第三组独立确认，十个掌印和五份金银花都进普通道具，隐卫装备不变。手动消耗和换站后能看原单',async t=>{
 const x=twelve(t),lookup=()=>x.store.getKunta(x.account).kunta,gear=()=>lookup().bag.map(r=>r.instanceId);
 const prior=gear(),v=third(x);await v.reply();
 assert.match(v.el('prize').textContent,/大手巴掌 × 10.*150.*金银花 × 5.*本机示意.*15 个/);
 assert.doesNotMatch(v.el('prize').textContent,/8 级|法宝/);
 v.press('组合领奖');v.press('再想想');v.press('组合领奖');v.win.emit('keydown',{key:'Escape'});
 assert.equal(v.calls.length,1);assert.equal(stock(x.profile(),palm),0);
 const {a,cmd}=await confirm(x),result=x.submit(cmd);await a.reply(result);
 assert.match(a.el('status').textContent,/领取成功.*普通道具/);
 assert.equal(result.receipt.after-result.receipt.before,150);
 assert.deepEqual([stock(x.profile(),palm),stock(x.profile(),tonic)],[10,5]);
 assert.deepEqual(gear(),prior);assert.ok(!a.find('隐卫背包'));assert.ok(!a.find('组合领奖'));
 a.press('看大手巴掌');assert.equal(a.messages[0].destination,palm);
 const k=lookup();assert.ok(k.dojo.energy<k.dojo.maxEnergy);
 const used=x.act({action:'useTonic',itemId:tonic,requestId:randomUUID(),expectedRevision:k.revision});
 assert.equal(used.kunta.dojo.energy,Math.min(k.dojo.maxEnergy,k.dojo.energy+35));
 const replay=x.submit(cmd);
 assert.equal(replay.replayed,true);assert.deepEqual(replay.receipt,result.receipt);
 assert.deepEqual([stock(x.profile(),palm),stock(x.profile(),tonic)],[10,4]);
 x.visit(scene,2);const old=third(x);await old.reply();
 assert.ok(!old.find('组合领奖'));assert.match(old.el('prize').textContent,/金银花 × 5/);
 assert.match(old.el('status').textContent,/本机.*35 精力/);old.press('道场行囊');assert.equal(old.messages[0].destination,'pack');
});

test('拒绝跨组塞票、错勋章、错道具及漏发，失联后只 GET 核对，离场不认迟到回单',async t=>{
 const x=twelve(t);
 for(const alter of [g=>g.reward.souvenir=false,g=>g.reward.tonicId='60040011',g=>g.reward.amount=9,
   g=>g.needs[1].required=1,g=>g.needs[3].name='精锐之师',g=>g.needs[0].count=8,
   (g,v)=>{v.challengeMore.splice(0,1);},(g,v)=>{v.challenge.needs[0].count=3;}]){
  const d=x.get(),a=third(x);alter(d.achievements.challengeMore[1],d.achievements);
  await a.reply(d);assert.ok(a.find('重新读取'));assert.equal(a.adopted.length,0);
 }
 const d=x.read(),w=wall(x);d.wall.rows.find(m=>m.id===medal(10)).required=1;
 await w.reply(d);assert.ok(w.btn('刷新'));
 const pending=await Promise.all(Array.from({length:4},()=>confirm(x)));
 const result=x.submit(pending[0].cmd);
 for(const [i,{a}] of pending.entries()){
  const data=structuredClone(result);
  if(i===0)data.profile.inventory.items.splice(-6,1);
  if(i===1)a.last().reject(Error('失联'));
  else if(i===3){a.host.BoxScenes.current='midao';a.host.emit('box:scenechanged');}
  if(i!==1)await a.reply(data);else await fixture.settle();
  assert.equal(a.adopted.length,0);
  if(i===3){assert.equal(a.messages.at(-1).type,'box-world-close-game');continue;}
  a.press('核对记录');assert.equal(a.last().options.body,undefined);await a.reply();
  assert.ok(!a.find('组合领奖'));assert.ok(a.find('看大手巴掌'));assert.equal(stock(x.profile(),palm),10);
  if(i===0)assert.match(a.el('status').textContent,/核对原单/);
  else assert.doesNotMatch(a.el('status').textContent,/领取成功/);
 }
});

test('背包不足不误报领取，旧版两组可正常切换。四枚徽章与掌印都是本机示意',async t=>{
 const x=twelve(t),{a}=await confirm(x);
 a.last().reject(Object.assign(Error('请给纪念物和精力道具留出 15 个空位。'),{status:409,code:'ACHIEVEMENT_BAG'}));
 await fixture.settle();assert.match(a.el('status').textContent,/15 个空位/);
 assert.equal(a.adopted.length,0);assert.equal(stock(x.profile(),palm),0);
 a.press('重新读取');assert.equal(a.last().options.body,undefined);await a.reply();
 assert.ok(a.find('组合领奖'));assert.equal(a.calls.length,3);
 const w=wall(x),d=x.read();d.wall.rows=d.wall.rows.filter(r=>r.source!=='challenge'||r.required<=8);
 d.profile.inventory.medals=[];await w.reply(d);
 assert.match(w.byId('hint').textContent,/仅有前两组/);assert.ok(!w.btn('第 3 组'));w.btn('第 2 组').click();
 assert.ok(w.btn('领取百战不跆勋章'));
 const old=third(x),v=x.get();v.achievements.challengeMore.splice(1);v.profile.inventory.medals=[];await old.reply(v);
 assert.match(old.el('status').textContent,/仅有前两组/);old.press('查看挑战好友第二组组合');
 assert.ok(old.find('好战之徒 · 去领章'));assert.ok(!old.find('查看挑战好友第三组组合'));
 names.forEach((name,i)=>{
  const path='canvas/medals/'+medal(i+9)+'.svg';
  assert.ok(source(path).includes(name+'勋章 · 本机图样'));assert.ok(source('local-backpack.css').includes(path));
 });
 assert.match(source('canvas/achievements/big-palm.svg'),/大手巴掌.*本机.*示意/);
});
