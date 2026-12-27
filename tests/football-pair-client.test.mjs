import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const read=name=>readFileSync(new URL('../public/legacy/'+name,import.meta.url),'utf8');
const source=read('local-live-gifts.js');
const id='12345678-1234-4000-a000-0123456789ab',other='b2345678-1234-4000-a000-0123456789ab';
const slots=[0,1,0,2,1,2],goal={item:'71000029',name:'红牌',fresh:true};
function client(guest=false,hats=['10315','10317']){
 let clock=1000000,active=true,connected=true;
 const timers=new Map(),events={},sent=[];
 class Node{
  constructor(tag){this.tag=tag;this.children=[];this.events={};this.attrs={};this.text='';}
  get textContent(){return this.text+this.children.map(x=>x.textContent).join('');}
  set textContent(value){this.text=String(value);this.children=[];}
  append(...kids){kids.forEach(k=>k.parentNode=this);this.children.push(...kids);}
  insertBefore(k,prior){k.parentNode=this;this.children.splice(this.children.indexOf(prior),0,k);}
  replaceChildren(...kids){this.children=[];this.append(...kids);}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(k=>k!==this);}
  contains(k){return this===k||this.children.some(x=>x.contains(k));}
  setAttribute(k,v){this.attrs[k]=String(v);}
  addEventListener(k,f){this.events[k]=f;}
  focus(){doc.activeElement=this;}
  click(){if(!this.disabled)this.events.click?.({stopPropagation(){}});}
  all(s){return this.children.flatMap(k=>[...(s.startsWith('.')?k.className.split(' ').includes(s.slice(1)):s===k.tag)?[k]:[],...k.all(s)]);}
  querySelector(s){return this.all(s)[0];}
 }
 const body=new Node('body'),doc={body,createElement:t=>new Node(t)},hit=new Node('hit');
 hit.className='peer';body.append(hit);
 const account=guest?'2000002':'1000001',name=guest?'传球队员':'接球手',target=guest?'1000001':'2000002';
 const peer={current:()=>active,hit,name,target};
 const profile={account,outfit:{hat:hats[Number(guest)]},server:1,scene:'square'};
 const context={document:doc,Date:{now:()=>clock},setTimeout(fn,ms){timers.set(fn,clock+ms);return fn;},clearTimeout(fn){timers.delete(fn);},
  addEventListener:(k,f)=>events[k]=f,BoxAPI:{getProfile:()=>profile},BoxScenes:{current:'square'},
  BoxOnline:{sceneEpoch:8,ready:true,liveGift(o){if(!connected)return false;sent.push({...o});return true;}}};
 vm.runInNewContext(source,context);
 const api=context.BoxLiveGifts,packet={type:'gift-pair',game:'football',account,scene:'square',server:1,id};
 const common={name,role:guest?'guest':'host',hats};
 const send=(data,arrived)=>api.receive({...packet,...data},arrived);
 const btn=label=>body.all('button').find(e=>e.textContent===label);
 const invite=(more={},arrived)=>send({phase:'invite',...common,serverTime:100,expiresAt:20100,...more},arrived);
 const play=(turn,more={},arrived)=>send({phase:'play',...common,serverTime:1000+turn*100,expiresAt:61000,turn,slots,...more},arrived);
 const done=(reward=goal,more={})=>send({phase:'done',reward,message:'不从消息文字取奖励',...more});
 const open=()=>api.football(peer,...hats);
 const start=()=>{
  if(!guest){open();const fire=btn('发出邀请');fire.click();fire.click();}
  invite();
  if(guest){const ok=btn('一起练球');ok.click();ok.click();}
 };
 return {send,open,invite,play,done,start,sent,btn,doc,body,hit,api,profile,context,peer,
  get:s=>body.querySelector(s),points:()=>body.all('.football-point'),text:()=>body.textContent,
  leave:()=>{active=false;},disconnect:()=>{connected=false;},emit:k=>events[k]?.(),
  tick(ms){clock+=ms;for(const [f,when] of [...timers])if(when<=clock&&timers.delete(f))f();}};
}

test('足球小将 · 双方同场，轮流传停再射门，一方领材料、一方只陪练',()=>{
 const host=client(),guest=client(true);
 for(const e of [host,guest])e.start();
 assert.deepEqual(host.sent,[{op:'football',target:'2000002',hat:'10315',peerHat:'10317'}]);
 assert.deepEqual(guest.sent,[{op:'accept',id}]);
 for(const [turn,slot] of slots.entries()){
  const me=turn%2?guest:host,peer=turn%2?host:guest;
  for(const e of [host,guest])e.play(turn);
  assert.equal(me.points().length,3);assert.equal(me.points().filter(p=>!p.disabled).length,1);
  assert.ok(peer.points().every(p=>p.disabled));assert.match(me.text(),/轮到你/);assert.match(peer.text(),/等伙伴/);
  assert.ok(me.points()[slot].attrs['aria-label'].endsWith(['传球','停球','传球','停球','传球','射门'][turn]));
  const n=me.sent.length;me.points()[(slot+1)%3].click();assert.equal(me.sent.length,n);
  if(turn===5){guest.done({item:'71000025',name:'喇叭',fresh:false});assert.equal(guest.btn('回到场景'),undefined);}
  const button=me.points()[slot];button.click();button.click();
  assert.equal(me.sent.length,n+1);assert.deepEqual(me.sent.at(-1),{op:'footballStep',id,turn,slot});
 }
 for(const bad of [{...goal,name:'海报'},{...goal,item:71000029},{...goal,fresh:1},{...goal,item:'71000025',name:'喇叭'}])host.done(bad);
 for(const bad of [{account:'9999999'},{server:2},{scene:'7'},{id:other},{game:'10361'}])host.done(goal,bad);
 assert.equal(host.btn('回到场景'),undefined);
 host.done();guest.done({item:'71000025',name:'喇叭',fresh:false});
 host.done({...goal,fresh:false});
 assert.match(host.text(),/收到 红牌 × 1/);assert.match(guest.text(),/领过喇叭.*不重复/);
 for(const e of [host,guest]){
  assert.equal(e.body.all('.passed').length,6);assert.ok(e.get('.scored'));
  assert.doesNotMatch(e.text(),/消息文字|盒币|福气火柴/);
  e.tick(65000);e.btn('回到场景').click();assert.equal(e.get('.live-gift'),undefined);
  assert.equal(e.sent.length,4);
 }
 assert.equal(host.doc.activeElement,host.hit);
});

test('足球小将 · 同款也可练，先看规则再确认，换装、撤销、拒绝与旧邀请互不干扰',()=>{
 const same=client(false,['10316','10316']);
 same.open();assert.match(same.text(),/本机练法.*60 秒.*本机材料.*你可得海报，伙伴可得海报.*学球.*每天每种 1 份/);
 same.btn('算了').click();assert.equal(same.sent.length,0);
 same.start();same.btn('取消邀请').click();assert.deepEqual(same.sent.at(-1),{op:'cancel',id});
 const guest=client(true);guest.invite();
 assert.match(guest.text(),/你可得喇叭，伙伴可得红牌/);assert.equal(guest.doc.activeElement,undefined);
 guest.play(0);assert.equal(guest.points().length,0);
 guest.btn('这次不了').click();assert.deepEqual(guest.sent,[{op:'decline',id}]);
 const stale=client();stale.open();stale.leave();stale.btn('发出邀请').click();assert.equal(stale.sent.length,0);
 const e=client();e.api.football(e.peer,'10315',10317);e.api.football(e.peer,'10315','10359');
 e.api.football(e.peer,'10316','10317');assert.equal(e.get('.live-gift'),undefined);
 e.open();e.profile.outfit.hat='10317';e.btn('发出邀请').click();assert.equal(e.sent.length,0);
 const switched=client();switched.start();switched.play(0);switched.profile.outfit.hat='10316';switched.emit('box:profile');
 assert.deepEqual(switched.sent.at(-1),{op:'cancel',id});assert.equal(switched.points().length,0);
 const old=client();old.api.ask({...old.peer,skill:'换礼'});assert.ok(old.btn('回家领套装'));old.btn('算了').click();
 old.start();old.send({phase:'done',game:'10360',reward:{fresh:true,toy:'溜溜球'}});
 old.send({phase:'end',game:undefined});assert.ok(old.btn('取消邀请'));
 old.send({phase:'end',message:'有一方离开。'});assert.match(old.text(),/有一方离开/);
});

test('足球小将 · 同一局、同帽序、同路线，错步、迟到回执、旧按钮及错单错误不放行',()=>{
 const e=client();
 e.open();e.btn('发出邀请').click();
 for(const invalid of [{name:'另一位'},{hats:['10315','10316']},{server:2},{role:'bad'},{id:'过期'},{expiresAt:19999}]){
  e.invite(invalid);assert.equal(e.btn('取消邀请'),undefined);
 }
 e.invite();e.play(1);e.play(0,{role:'guest'});e.play(0,{name:'另一个'});e.play(0,{hats:['10317','10315']});
 for(const bad of [[],[1,0,0,1,2,1],[0,1,2,1,0,3],[0,1,2,1,0,1.5],[0,1,2,0,2,'0'],new Array(6)])e.play(0,{slots:bad});
 assert.equal(e.points().length,0);
 e.play(0);const first=e.points()[0];
 e.done();e.play(1);assert.equal(first.disabled,false);first.click();
 e.play(1,{id:other});e.play(1,{expiresAt:61001});e.play(1,{slots:[0,2,1,0,1,2]});
 for(const more of [{id:other},{game:undefined},{turn:1},{turn:undefined},{account:'9999999'}])
   e.send({phase:'error',turn:0,...more});
 assert.ok(e.points().every(t=>t.disabled));
 e.send({phase:'error',turn:0,message:'请重试'});assert.equal(e.points()[0].disabled,false);
 e.points()[0].click();e.play(1);e.play(2);
 first.click();assert.equal(e.sent.length,3);assert.equal(e.points()[0].disabled,false);
 e.points()[0].click();assert.deepEqual(e.sent.at(-1),{op:'footballStep',id,turn:2,slot:0});
 e.send({phase:'error',turn:0});assert.ok(e.points().every(p=>p.disabled));
 e.btn('结束本轮').click();e.play(3);e.done();assert.equal(e.points().length,0);
 assert.deepEqual(e.sent.at(-1),{op:'cancel',id});
});

test('足球小将 · 冷加载扣除已过时间，断线、换场与换号后不出手，不补投',()=>{
 const late=client(true);late.invite({},980000);assert.equal(late.get('.live-gift'),undefined);
 const ask=client(true);ask.invite({},985000);assert.match(ask.text(),/还剩 5 秒/);
 ask.tick(5000);assert.match(ask.text(),/过期/);assert.equal(ask.sent.length,0);
 const busy=client();busy.open();busy.btn('发出邀请').click();busy.send({phase:'error',id:undefined,message:'暂时不能邀请'});
 assert.match(busy.text(),/暂时不能邀请/);assert.equal(busy.get('.live-gift'),undefined);
 const slow=client(true);slow.start();slow.tick(7500);assert.deepEqual(slow.sent.at(-1),{op:'cancel',id});
 const t=client();t.start();t.play(0,{},942000);assert.equal(t.get('.football-clock').textContent,'2 秒');
 t.points()[0].click();t.play(1);t.tick(2000);assert.equal(t.points().length,0);
 assert.deepEqual(t.sent.at(-1),{op:'cancel',id});assert.match(t.text(),/时间到/);
 const lost=client();lost.start();lost.play(0);lost.disconnect();lost.points()[0].click();
 assert.equal(lost.points().length,0);assert.match(lost.text(),/连接已断开/);assert.equal(lost.sent.length,1);
 for(const change of [e=>e.context.BoxOnline.sceneEpoch++,e=>e.context.BoxScenes.current='5',e=>e.profile.server++,e=>e.profile.account='3333333',e=>e.emit('box:logout')]){
  const e=client();e.start();e.play(0);const tile=e.points()[0];change(e);tile.click();assert.equal(e.sent.length,1);
  assert.equal(e.points().length,0);
 }
});

test('足球小将 · 复用职业课草坪、盒子、足球与三帽，触屏三列，减少动态时保留落点',()=>{
 const css=read('local-live-gifts.css');
 for(const file of ['pitch-v1.png','stripe-ball-v1.png','box-poses-v1.png'])
  assert.ok(css.includes('life/football-juggle/'+file));
 for(const id of ['10315','10316','10317'])assert.ok(css.includes('assets/wear/video/'+id+'.svg'));
 assert.match(css,/\.football-field\{[^}]*repeat\(3,1fr\)/);
 assert.match(css,/\.football-point\{[^}]*touch-action:manipulation/);
 assert.match(css,/prefers-reduced-motion:no-preference\)\{\s*\.football-field[\s\S]*@keyframes football-shot-703/);
});
