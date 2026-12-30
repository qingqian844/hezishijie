import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {runInNewContext} from 'node:vm';
import bag from './helpers/auth-kunta-fixture.cjs';
import {source,medal,scene,world,album,counter,fixture} from './helpers/challenge-friends.mjs';

const titles=['百战不跆','身经百战','无往不利','好战之徒'];
const title=n=>titles[n-5]+'勋章';
const set=x=>x.get().achievements.challengeMore[0];
const wall=x=>counter('medals',scene,'#challenge2',{},x.profile());
const second=x=>album(x,'#friends2');
const click=(x,n)=>x.write({action:'claim',id:medal(n),ticket:x.read().wall.ticket,requestId:randomUUID()});
function eight(t,{both=false}={}){
 const x=world(t);
 for(let i=1;i<=8;i++){
  x.play(i<8);
  if(both||i>4)click(x,i);
 }
 return x;
}
async function collect(x){
 const a=second(x);await a.reply();a.press('组合领奖');
 const yes=a.press('确认领取');yes.onclick();
 assert.equal(a.calls.length,2);
 const {body}=a.last().options,result=x.submit(body);
 assert.deepEqual(structuredClone(body),{action:'collect',id:'friends2',confirmed:true,requestId:body.requestId,
  ticket:result.receipt.ticket,scene,server:1});
 return {a,result,body};
}

test('战绩从本人的挑战记录打开荣誉墙，满首组后看累计第 5 场。好友一方不加章',async t=>{
 const x=world(t);x.ready();x.play();
 const e=fixture.setup({script:'canvas/yinwei/records.js',appId:'records',account:x.account,scene,profilePatch:x.profile(),search:''});
 const req=e.requests[0],q=Object.fromEntries(new URL(req.url,'https://local.test').searchParams);
 e.ack(req,x.store.getKuntaRecords(x.account,{...q,page:Number(q.page)}));await fixture.settle();
 assert.match(e.app.textContent,/共 5 场/);e.button('查好友勋章').click();
 assert.deepEqual(e.messages[0].data,{type:'box-world:journey-go',rule:'challenge-wall',destination:'challenge',target:x.target});
 assert.equal(e.requests.length,1);
 const w=counter('medals',scene,'#challenge',{},x.profile());await w.reply(x.read());
 assert.equal(w.btn('第 2 组').attrs['aria-pressed'],'true');
 assert.match(w.byId('hint').textContent,/本机.*5 至 8 场.*百战不跆.*待核/);
 assert.ok(w.btn('领取百战不跆勋章'));assert.ok(w.btn('去切磋 · 身经百战'));
 assert.deepEqual(x.get().achievements.challenge.needs.map(m=>m.count),[4,4,4,4]);
 assert.deepEqual(set(x).needs.map(m=>m.count),[5,5,5,5]);
 assert.equal(x.store.getAchievements(x.peer.account,x.peer.ctx).achievements.challengeMore[0].needs[0].count,0);
 const old=w.btn('领取百战不跆勋章');w.btn('第 1 组').click();old.click();
 assert.equal(w.requests.length,1);assert.ok(w.btn('佩戴坚甲利兵勋章'));
 assert.match(w.btn('第 2 组').className,/pending/);
 w.btn('第 2 组').click();w.btn('去切磋 · 身经百战').click();
 assert.equal(w.messages[0].destination,'friend-spar');
});

test('荣誉墙 · 第二组独立领章，核对失联单，手动戴上和摘下，切换不沿用旧按钮',async t=>{
 const x=world(t),w=wall(x);await w.reply(x.read());
 for(let n=1;n<=8;n++){
  x.play();w.btn('刷新进度').click();await w.reply(x.read());
  for(let i=5;i<=8;i++)assert.equal(!!w.btn('领取'+title(i)),n>=i);
 }
 for(const n of [8,5,7,6]){
  const b=w.btn('领取'+title(n)),count=w.requests.length;b.click();b.click();
  assert.equal(w.requests.length,count+1);
  const body=w.requests.at(-1).body,result=x.write(body);
  assert.equal(body.id,medal(n));assert.equal(body.action,'claim');
  if(n===7){
   w.pending.shift().reject(Error('断线'));await fixture.settle();
   w.btn('核对收据').click();assert.deepEqual(w.requests.at(-1).body,body);
   const replay=x.write(body);assert.ok(replay.replayed);await w.reply(replay);
  }else await w.reply(result);
  assert.ok(w.btn('佩戴'+title(n)));
 }
 assert.equal(x.read().wall.worn,'');
 assert.equal(x.get().achievements.challenge.ready,false);assert.equal(set(x).ready,true);
 for(const label of ['佩戴','摘下']){
  w.btn(label+title(6)).click();await w.reply(x.write(w.requests.at(-1).body));
  assert.equal(x.read().wall.worn,label==='佩戴'?medal(6):'');
 }
 assert.doesNotMatch(w.btn('第 2 组').className,/pending/);
 w.btn('成就达人').click();
 assert.deepEqual(structuredClone(w.messages),[{type:'box-world:journey-go',rule:'medals',target:x.target,destination:'friend-collect2'}]);
});

test('成就达人 · 前五组和两组切换，第二组独立确认。领齐后查实际背包，不代用枸杞或换装',async t=>{
 const x=eight(t),a=album(x,'');await a.reply();
 assert.equal(a.el('groups').children.length,5);
 a.press('隐卫挑战');a.press('查看挑战好友第二组组合');
 assert.match(a.el('prize').textContent,/狼头喇叭 × 10.*150.*枸杞 × 5.*8 级.*40 精力/);
 assert.match(a.el('guide').textContent,/本机.*5 至 8 场.*保留勋章/);
 assert.match(a.el('groups').textContent,/8 \/ 16 场.*百战不跆.*待核/);
 a.press('隐卫试炼');a.press('查看英雄套装组合');a.press('隐卫挑战');
 a.press('组合领奖');assert.ok(a.find('查看挑战好友组合').disabled);
 a.press('再想想');a.press('组合领奖');a.win.emit('keydown',{key:'Escape'});assert.equal(a.calls.length,1);
 a.press('荣誉墙');assert.equal(a.messages[0].destination,'challenge2');
 const {a:u,result}=await collect(x);await u.reply(result);
 assert.equal(u.adopted.length,1);assert.match(u.el('status').textContent,/领取成功/);
 assert.match(u.el('prize').textContent,new RegExp(result.receipt.before+' → '+result.receipt.after));
 assert.equal(result.receipt.after-result.receipt.before,150);assert.equal(result.replayed,false);
 assert.equal(x.get().achievements.challenge.receipt,undefined);assert.ok(!u.find('组合领奖'));
 assert.deepEqual(x.profile().inventory.items.slice(-5),Array(5).fill(['枸杞','60040011',3]));
 u.press('隐卫背包');assert.equal(u.messages[0].destination,'equipment');
 const k=x.store.getKunta(x.account),gear=k.kunta.bag.filter(i=>i.itemId==='relic:61020037');
 assert.equal(gear.length,10);assert.ok(gear.every(i=>i.levelReq===8&&i.type==='auxiliary'&&i.equippedSlot==null));
 const b=bag.setup({account:x.account,search:'?view=bag'});await b.boot(k);
 b.button('法宝和法具').click();b.button('狼头喇叭 × 1').click();assert.equal(b.button('辅助位 1').disabled,k.kunta.level<8);
 b.button('×').click();b.button('恢复精力').click();b.button('枸杞 × 5').click();
 assert.match(b.get('.ak-dialog').textContent,/40 点精力/);assert.equal(b.requests.some(r=>r.options.method==='POST'),false);
 const v=second(x);await v.reply();v.press('道场行囊');assert.equal(v.messages[0].destination,'pack');
});

test('失联重读只认原组。另一组的领章票随领奖刷新，换站回看不拿当前密令冒充旧余额',async t=>{
 const x=eight(t,{both:true}),ticket=x.get().achievements.challenge.ticket;
 const {a,result,body}=await collect(x);
 a.last().reject(Error('已成交但断线'));await fixture.settle();assert.equal(a.adopted.length,0);
 a.press('核对记录');assert.equal(a.last().options.body,undefined);await a.reply();
 assert.match(a.el('status').textContent,/核对原单/);assert.ok(!a.find('组合领奖'));
 a.press('查看挑战好友组合');a.press('组合领奖');a.press('确认领取');
 const first=a.last().options.body;
 assert.equal(first.id,'friends');assert.notEqual(first.ticket,ticket);
 const f=x.submit(first);await a.reply(f);assert.equal(f.receipt.before,result.receipt.after);
 assert.equal(x.submit(body).replayed,true);
 a.press('查看挑战好友第二组组合');assert.match(a.el('prize').textContent,/狼头喇叭/);
 x.visit(scene,2);const w=second(x);await w.reply();
 assert.ok(!w.find('组合领奖'));assert.equal(w.calls.length,1);
 assert.match(w.el('prize').textContent,new RegExp(result.receipt.before+' → '+result.receipt.after));
 assert.equal(w.el('orders').textContent,'密令 '+f.receipt.after);
});

test('只按有证据的完整分组开放，防漏章、串组、错数量和过期场景',async t=>{
 const x=eight(t,{both:true});
 for(const alter of [
  rows=>rows.pop(),rows=>rows[0].count=4,rows=>rows[1].required=2,
  rows=>rows[2].eligible=false,rows=>rows[2].id=medal(2),rows=>rows[3].name='百战不殆勋章'
 ]){
  const d=x.read(),w=wall(x),n=d.wall.rows.findIndex(r=>r.id===medal(5));
  const rows=d.wall.rows.splice(n,4);alter(rows);d.wall.rows.splice(n,0,...rows);
  await w.reply(d);assert.ok(w.btn('刷新'));assert.equal(w.adopted.length,0);
 }
 for(const alter of [
  (g,v)=>g.ticket=v.challenge.ticket,g=>g.id='friends',g=>g.needs[3].count=4,
  g=>g.reward.tonicId='60040006',g=>g.reward.orders=100,g=>g.reward.amount=1,
  (g,v)=>v.challengeMore.push(g),(g,v)=>delete v.challenge
 ]){
  const d=x.get(),a=second(x);alter(d.achievements.challengeMore[0],d.achievements);
  await a.reply(d);assert.ok(a.find('重新读取'));assert.equal(a.adopted.length,0);
 }
 const {a,result}=await collect(x);result.profile.inventory.items.pop();await a.reply(result);
 assert.equal(a.adopted.length,0);assert.ok(a.find('核对记录'));assert.ok(!a.find('组合领奖'));
 a.press('核对记录');a.host.BoxScenes.current='midao';a.host.emit('box:scenechanged');
 await a.reply();assert.equal(a.adopted.length,0);assert.equal(a.messages[0].type,'box-world-close-game');
});

test('旧版四章可照常领取，缺第二组时从第二组入口回到第一组，第二组徽章均标本机',async t=>{
 const x=world(t);x.play();
 const w=wall(x),d=x.read();d.wall.rows=d.wall.rows.filter(m=>m.source!=='challenge'||m.required<=4);await w.reply(d);
 assert.ok(w.btn('领取牛刀小试勋章'));assert.ok(!w.btn('第 2 组'));assert.match(w.byId('hint').textContent,/仅有第一组/);
 const a=second(x),old=x.get();delete old.achievements.challengeMore;
 await a.reply(old);assert.match(a.el('status').textContent,/仅有第一组/);
 a.press('牛刀小试 · 去领章');assert.equal(a.messages[0].destination,'challenge');
 for(let n=5;n<=8;n++){
  const path='canvas/medals/'+medal(n)+'.svg';assert.ok(source(path).includes(title(n)+' · 本机图样'));
  assert.ok(source('local-backpack.css').includes('[data-medal="'+medal(n)+'"]{--medal-icon:url("'+path+'")}'));
 }
});
test('枸杞从成就达人进入本人道场行囊，点选后不耗物，确认一份后回看原单',async t=>{
 const x=eight(t),{a,result}=await collect(x);await a.reply(result);
 a.press('道场行囊');assert.equal(a.messages[0].destination,'pack');
 const {Events,document,Element}=bag.dom(),requests=[];
 Object.defineProperty(Element.prototype,'lastChild',{get(){return this.children.at(-1);}});
 const byId=id=>document.getElementById(id),host=new Events(),root=new Events();
 for(const id of ['dojo','actor','courses','tools','message','rank','close','popup']){
  const el=new Element('div');el.id=id;(byId('dojo')||document.body).append(el);
 }
 host.dispatchEvent=e=>host.emit(e.type,e);
 host.BoxAPI={getProfile:x.profile,adopt(){},request:(url,options)=>new Promise(resolve=>requests.push({url,options,resolve}))};
 Object.assign(root,{window:root,parent:host,document,crypto:{randomUUID},
  location:{search:'?view=pack',origin:'https://local.test'},performance:{now:()=>0},
  CustomEvent:class{constructor(type,{detail}){this.type=type;this.detail=detail;}},
  setInterval:()=>1,clearInterval(){},sessionStorage:{getItem:()=>null,setItem(){},removeItem(){}}});
 runInNewContext(source('canvas/yinwei/training.js'),root);
 const initial=x.store.getKunta(x.account),d=initial.kunta.dojo;
 assert.ok(d.energy<d.maxEnergy);
 requests[0].resolve(initial);await fixture.settle();
 const press=name=>{
  const b=byId('popup').querySelectorAll('button').find(e=>e.textContent===name);
  assert.ok(b&&!b.disabled,byId('popup').textContent);b.click();return b;
 };
 press('枸杞 ×5　+40');assert.equal(requests.length,1);
 const b=press('确认使用');b.click();assert.equal(requests.length,2);
 const q=requests.at(-1),cmd=structuredClone(q.options.body);
 assert.equal(cmd.action,'useTonic');assert.equal(cmd.itemId,'60040011');
 const used=x.act(cmd);q.resolve(used);await fixture.settle();
 assert.equal(used.kunta.dojo.energy,Math.min(d.maxEnergy,d.energy+40));
 assert.equal(used.kunta.dojo.tonics.find(r=>r.itemId===cmd.itemId).quantity,4);
 const again=second(x);await again.reply();
 assert.ok(!again.find('组合领奖'));assert.match(again.el('status').textContent,/枸杞.*40 精力/);
});
