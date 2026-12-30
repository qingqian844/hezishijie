import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {source,medal,scene,world,album,counter,fixture} from './helpers/challenge-friends.mjs';

const armor='10373',hero='10372',titles=['百战百胜','骁勇善战','武艺超群','战无不胜'];
const cap=[armor,'隐卫战甲',0,'Infinity','achievement-v1'];
const arm=x=>album(x,'#friends4'),wall=x=>counter('medals',scene,'#challenge4',{},x.profile());
const latest=d=>d.achievements.challengeMore[2];
const claim=(x,n)=>x.write({action:'claim',id:medal(n),ticket:x.read().wall.ticket,requestId:randomUUID()});
function complete(t){
 const x=world(t);
 for(let n=1;n<=16;n++){x.play();if(n>12)claim(x,n);}
 return x;
}
async function submit(x){
 const a=arm(x);await a.reply();
 const ticket=latest(x.get()).ticket;
 a.press('组合领奖');assert.match(a.el('status').textContent,/一顶隐卫战甲盒帽.*不会自动/);
 assert.doesNotMatch(a.el('status').textContent,/密令|法宝|精力|英雄套装/);
 assert.ok(a.find('查看挑战好友第三组组合').disabled);
 const b=a.press('确认领取');b.onclick();assert.equal(a.calls.length,2);
 const body=a.last().options.body;
 assert.deepEqual(structuredClone(body),{action:'collect',id:'friends4',scene,server:1,requestId:body.requestId,confirmed:true,ticket});
 return {a,body};
}

test('战绩与战报仍只转荣誉墙，四组明确分开。第十三场解锁第四组第一枚，个人可查看全部前组',async t=>{
 const x=world(t);
 for(let i=1;i<=12;i++){x.play();claim(x,i);}
 x.play();
 const r=fixture.setup({account:x.account,scene,appId:'records',script:'canvas/yinwei/records.js',search:'',profilePatch:x.profile()});
 r.ack(r.requests[0],x.store.getKuntaRecords(x.account,{tab:'history',page:1,direction:'all'}));await fixture.settle();
 r.button('查好友勋章').click();assert.equal(r.messages.at(-1).data.destination,'challenge');
 const w=counter('medals',scene,'#challenge',{},x.profile());await w.reply(x.read());
 assert.equal(w.btn('第 4 组').attrs['aria-pressed'],'true');
 assert.match(w.byId('hint').textContent,/本机图样与门槛.*13 至 16.*无需连胜/);
 assert.ok(w.btn('领取百战百胜勋章'));assert.ok(w.btn('去切磋 · 骁勇善战'));
 for(const [i,s] of ['佩戴牛刀小试勋章','佩戴百战不跆勋章','佩戴渐露锋芒勋章','领取百战百胜勋章'].entries()){
  w.btn('第 '+(i+1)+' 组').click();assert.ok(w.btn(s));
 }
 assert.equal(w.requests.length,1);
 const a=arm(x);await a.reply();
 assert.match(a.el('groups').className,/four-sets/);assert.equal(a.el('groups').children.length,5);
 assert.match(a.el('guide').textContent,/本机门槛.*13 至 16/);
 a.press('百战百胜 · 去领章');assert.equal(a.messages[0].destination,'challenge4');
 const b=arm(x);await b.reply();b.press('战无不胜 · 去切磋 · 13/16');assert.equal(b.messages[0].destination,'friend-spar');
});

test('未领前三组也能逐枚达标并手动领第四组，佩戴后再回本组组合，不代领帽',async t=>{
 const x=world(t),w=wall(x);
 for(let n=1;n<=12;n++)x.play();await w.reply(x.read());
 for(let n=13;n<=16;n++){
  x.play();w.btn('刷新进度').click();await w.reply(x.read());
  titles.forEach((s,i)=>assert.equal(!!w.btn('领取'+s+'勋章'),n>=13+i));
 }
 for(const n of [15,14,16,13]){
  const b=w.btn('领取'+titles[n-13]+'勋章'),before=w.requests.length;
  b.click();b.click();assert.equal(w.requests.length,before+1);
  const cmd=w.requests.at(-1).body;assert.equal(cmd.id,medal(n));await w.reply(x.write(cmd));
 }
 w.btn('佩戴战无不胜勋章').click();await w.reply(x.write(w.requests.at(-1).body));
 assert.equal(x.read().wall.worn,medal(16));
 const v=x.get().achievements;
 assert.deepEqual([v.challenge,...v.challengeMore].map(g=>[g.ready,g.needs[0].count]),[[false,4],[false,8],[false,12],[true,16]]);
 w.btn('成就达人').click();assert.equal(w.messages[0].destination,'friend-collect4');
 assert.ok(!x.profile().inventory.caps.some(c=>String(c[0])===armor));
});

test('成就达人 · 战甲八向预览和取消都不写入，不错用英雄套装。仅得一顶 10373 后手动穿脱',async t=>{
 const x=complete(t),u=arm(x),before=x.profile(),orders=x.get().achievements.orders;
 await u.reply();
 assert.match(u.el('prize').textContent,/隐卫战甲 × 1.*本机示意/);
 assert.doesNotMatch(u.el('prize').textContent,/法宝|精力|密令|英雄套装/);
 for(let n=0;n<8;n++){
  const b=u.find('转动隐卫战甲预览 · '+(n+1)+' / 8'),pic=b.children[0];
  assert.equal(pic.src,armor+'-'+Math.min(n,8-n)+'.svg');
  assert.equal(pic.getAttribute('data-mirror')==='true',n>4);b.onclick();
 }
 assert.ok(u.find('转动隐卫战甲预览 · 1 / 8'));
 u.press('隐卫试炼');u.press('查看英雄套装组合');
 assert.match(u.el('prize').textContent,/英雄套装/);assert.equal(u.el('prize').querySelectorAll('img')[0].src,hero+'-0.svg');
 u.press('隐卫挑战');assert.match(u.el('prize').textContent,/隐卫战甲/);
 u.press('组合领奖');u.press('再想想');u.press('组合领奖');u.win.emit('keydown',{key:'Escape'});
 assert.equal(u.calls.length,1);assert.deepEqual(x.profile(),before);
 const {a,body}=await submit(x),result=x.submit(body);
 assert.deepEqual(result.receipt,{...structuredClone(body),at:result.receipt.at,hat:armor,reward:{hat:armor,name:'隐卫战甲',amount:1}});
 await a.reply(result);assert.equal(a.adopted.length,1);
 assert.deepEqual(x.profile().inventory.caps,[...before.inventory.caps,cap]);
 assert.deepEqual(x.profile().inventory.items,before.inventory.items);
 assert.deepEqual(x.profile().outfit,before.outfit);assert.equal(x.get().achievements.orders,orders);
 assert.equal(x.profile().coins,before.coins);assert.ok(!a.find('组合领奖'));
 assert.ok(!a.find('隐卫背包'));assert.ok(!a.find('道场行囊'));a.press('去试戴');
 assert.equal(a.messages[0].destination,armor);assert.equal(x.profile().outfit.hat,before.outfit.hat);
 x.store.updateProfile(x.account,{outfit:{hat:armor}});assert.equal(x.profile().outfit.hat,armor);
 x.store.updateProfile(x.account,{outfit:{hat:'default'}});assert.equal(x.profile().outfit.hat,'default');
 assert.equal(x.submit(body).replayed,true);assert.deepEqual(x.profile().inventory.caps,[...before.inventory.caps,cap]);
});

test('旧数字帽和已寄售不可重复领取，英雄套装不抵战甲。查过往回单可不持有，当前没有同款不跳包',async t=>{
 const x=complete(t);
 for(const own of [10373,'10373',null]){
  const d=x.get(),g=latest(d);
  if(own)d.profile.inventory.caps.push([own,'隐卫战甲']);
  Object.assign(g,{owned:!!own,listed:!own,ready:false});delete g.ticket;
  const a=arm({...x,profile:()=>d.profile});await a.reply(d);assert.ok(!a.find('组合领奖'));
  assert.match(a.el('status').textContent,own?/已有同款/:/寄售/);assert.equal(!!a.find('去试戴'),!!own);
 }
 const d=x.get();d.profile.inventory.caps.push([hero,'英雄套装']);d.achievements.groups[4].owned=true;
 const a=arm({...x,profile:()=>d.profile});await a.reply(d);assert.ok(a.find('组合领奖'));
 const {a:b,body}=await submit(x),ok=x.submit(body);
 b.last().reject(Error('离线'));await fixture.settle();b.press('核对记录');assert.equal(b.last().options.body,undefined);
 const old=x.get();old.profile.inventory.caps.pop();latest(old).owned=false;
 await b.reply(old);assert.match(b.el('status').textContent,/已.*核对原单.*没有战甲/);assert.ok(!b.find('去试戴'));assert.ok(!b.find('组合领奖'));
 x.visit(scene,2);const c=arm(x);await c.reply();assert.ok(c.find('去试戴'));
 assert.equal(latest(x.get()).receipt.requestId,ok.receipt.requestId);
});

test('拒绝伪装成法宝的战甲、错误帽号、回单额外发奖与旧场景迟到。旧三组仍可逐页查看',async t=>{
 const x=complete(t);
 for(const alter of [
   g=>g.reward.orders=150,g=>g.reward.hat=hero,g=>g.reward.name='英雄套装',g=>g.reward.amount=2,
   g=>g.needs[0].required=12,g=>g.needs[1].count=15,g=>g.needs[2].name='武艺超群',
   g=>g.owned=true,g=>g.listed=true,g=>g.needs[3].id=medal(6)
 ]){
  const d=x.get(),a=arm(x);alter(latest(d));await a.reply(d);assert.ok(a.find('重新读取'));assert.equal(a.adopted.length,0);
 }
 const old=x.get();old.achievements.challengeMore.pop();
 const legacy=arm(x);await legacy.reply(old);assert.match(legacy.el('status').textContent,/前三组/);
 legacy.press('查看挑战好友第三组组合');assert.match(legacy.el('prize').textContent,/大手巴掌/);
 const list=x.read();list.wall.rows=list.wall.rows.filter(r=>r.source!=='challenge'||r.required<=12);
 list.wall.worn='';const w=wall(x);await w.reply(list);assert.ok(!w.btn('第 4 组'));assert.match(w.byId('hint').textContent,/前三组/);
 const pending=await Promise.all(Array.from({length:5},()=>submit(x)));
 const grant=x.submit(pending.at(-1).body);
 for(const [n,{a,body}] of pending.entries()){
  const d=structuredClone(grant);
  d.receipt.requestId=body.requestId;latest(d).receipt.requestId=body.requestId;
  if(n===0){d.receipt.before=0;latest(d).receipt.before=0;}
  if(n===1)d.profile.inventory.caps.at(-1)[4]='wrong';
  if(n===2)d.profile.inventory.caps.at(-1)[0]=hero;
  if(n===3)d.achievements.orders++;
  if(n===4){a.host.BoxScenes.current='midao';a.host.emit('box:scenechanged');}
  await a.reply(d);assert.equal(a.adopted.length,0);
  if(n<4)assert.ok(a.find('核对记录'));else assert.equal(a.messages[0].type,'box-world-close-game');
 }
 titles.forEach((s,i)=>{
  const path='canvas/medals/'+medal(i+13)+'.svg';
  assert.ok(source(path).includes(s+'勋章 · 本机图样'));assert.ok(source('local-backpack.css').includes(path));
 });
});
