import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {clone,dom,settle,setup,canonical} from './helpers/tower-client-fixture.cjs';
import {expeditionStages,expeditionCatalog} from '../server/expedition-catalog.mjs';
import * as mod from '../public/legacy/canvas/yinwei/dragon-summon.js';

const base='public/legacy/canvas/yinwei/',origin='http://localhost:3210';
const src=readFileSync(base+'dragon-contest.js','utf8');
const source=src.replace(/import\('\.\/dragon-summon\.js\?v=video-\d+'\)/,'root.fetchSummon()');
const day='2012-10-01',zero=Date.parse(day+'T00:00:00+08:00'),now=zero+72000000;
const actor={account:'1234567',server:1,scene:'1'},path='/api/dragon-summon';
const ids=[1072,1073,1512,1513,1106,1107,1176,1177];
const fields=['怪学生','教导主任','外语老师','数学老师','菜蘑菇','幻彩蘑菇','仙人球','仙人守卫'];
function contest(){
 return {...actor,day,current:day,now,phase:'night',enrolled:true,busy:false,version:0,ticket:'a'.repeat(64),
  me:{level:1,stamina:56,strength:6,agility:10},team:null,joinedAt:null,history:[],
  teams:{green:{members:0,morale:0},fire:{members:0,morale:0}},winner:null,
  morale:0,tickets:1,earned:0,battles:[],rivals:[],targets:[]};
}
function view(edit={}){
 return {...actor,day,now,enrolled:true,busy:false,team:'green',morale:3,cost:4,tickets:6,fieldEarned:2,
  contestEarned:1,spent:0,version:6,ticket:'a'.repeat(64),stock:1,full:false,history:[],...edit};
}
function player(v){
 return {account:actor.account,server:v.server,scene:v.scene,coins:71,revision:200,
  inventory:{items:[['其他','101',1],...Array.from({length:v.stock},()=>['小瓶药水','60040002',3])]}};
}
function settled(b,before=view(),dragon='gold'){
 const {day,scene,server,version,cost,requestId}=b,at=before.now,after=b.tickets-cost;
 const receipt={action:'summon',day,scene,server,version,cost,requestId,at,after,before:b.tickets,
  morale:before.morale,dragon,reward:{itemId:'60040002',name:'小瓶药水',quantity:1,energy:3,before:before.stock,after:before.stock+1}};
 const dragonSummon={...before,version:version+1,ticket:'b'.repeat(64),tickets:after,stock:before.stock+1,
  spent:before.spent+cost,history:[receipt,...before.history].slice(0,10)};
 return {dragonSummon,receipt,replayed:false,profile:player(dragonSummon)};
}

async function screen({hash='#summon',scene='1',load}={}){
 const {Events,document}=dom(),host=new Events(),root=new Events(),requests=[],adopted=[],travel=[],timers=new Map();
 const app=document.createElement('main');app.id='dragon-app';document.body.append(app);
 let clock=0,serial=0,profile={...actor,scene,revision:10},opens=0;
 const api={
  getProfile:()=>profile,
  request(url,options){return new Promise((ok,no)=>requests.push({url,options,ok,no}));},
  adopt(p){adopted.push(p);profile=p;host.emit('box:profile');}
 };
 Object.assign(host,{BoxAPI:api,postMessage:(data,origin)=>travel.push({data:clone(data),origin}),
  BoxOnline:{ready:true,room:{server:1,scene}}});
 Object.assign(root,{parent:host,location:{hash,origin},performance:{now:()=>clock},crypto:{randomUUID},
  setTimeout:(fn,ms)=>{timers.set(++serial,{fn,at:clock+ms});return serial;},clearTimeout:n=>timers.delete(n),
  fetchSummon(){opens++;return load?load():Promise.resolve(mod);}});
 assert.notEqual(src,source);vm.runInNewContext(source,{window:root,document});
 const btn=label=>app.querySelectorAll('button').find(b=>b.textContent===label||b.getAttribute('aria-label')===label);
 const text=()=>app.textContent;
 const press=label=>{const b=btn(label);assert.ok(b&&!b.disabled,label+' 无法点击。'+text());b.click();return b;};
 const last=()=>requests.at(-1);
 const body=()=>clone(last().options.body);
 const reply=async data=>{last().ok(clone(data));await settle();};
 const fail=async(status,code)=>{last().no(Object.assign(Error('未接收'),{status,code}));await settle();};
 const show=v=>reply({dragonSummon:v});
 const preview=async v=>{press('预览召唤');assert.equal(last().url,path);await show(v);};
 const submit=async v=>{await preview(v);return press('确认用 '+v.cost+' 张券');};
 await settle();
 return {root,host,app,requests,adopted,travel,timers,text,press,btn,last,body,reply,fail,show,preview,submit,
  opens:()=>opens,actor:()=>profile,set:p=>{profile={...profile,...p};host.emit('box:profile');},
  tick(ms){clock+=ms;for(const [i,t]of [...timers])if(t.at<=clock){timers.delete(i);t.fn();}}};
}
async function open(v=view()){
 const x=await screen({scene:v.scene});assert.equal(x.last().url,path);await x.show(v);return x;
}
test('龙之召唤 · 盛典页面按需载入，入口、返回和直接回城东不会自动花券',async()=>{
 const x=await screen({hash:''});assert.equal(x.opens(),0);
 await x.reply({dragonContest:contest()});
 x.press('龙之召唤');await settle();assert.equal(x.opens(),1);
 assert.equal(x.last().url,path);await x.show(view());
 x.press('回到盛典');assert.equal(x.last().url,'/api/dragon-contest');
 await x.reply({dragonContest:contest()});x.press('舞龙大赛');x.press('双方战况');x.press('去召唤');await settle();
 assert.equal(x.last().url,path);assert.ok(x.requests.every(r=>!r.options.body));
 const e=await open(view({scene:'4'}));assert.equal(e.requests.length,1);assert.match(e.text(),/龙之召唤/);
});

test('龙之召唤 · 0 至 6 点士气，确认前重读，三种神龙只按实收药水回单展示',async()=>{
 for(let morale=0;morale<=6;morale++){
  const v=view({morale,team:morale?'green':null,cost:7-morale,tickets:7,version:7});
  const x=await open(v);await x.preview(v);assert.ok(x.text().includes('花 '+v.cost+' 张'));
  x.press('先不召唤');assert.ok(x.requests.every(r=>!r.options.body));
  const button=await x.submit(v);button.click();
  const b=x.body();assert.equal(x.last().url,path+'/action');
  assert.deepEqual(b,{action:'summon',day,scene:'1',server:1,version:7,ticket:v.ticket,cost:v.cost,tickets:7,
   confirmed:true,requestId:b.requestId});
  assert.equal(x.requests.filter(r=>r.options.body).length,1);
  const d=settled(b,v,['gold','green','fire'][morale%3]);await x.reply(d);
  assert.ok(x.text().includes('召来了'+['金龙','青龙','火龙'][morale%3]));
  assert.ok(x.text().includes('舞龙券 '+morale+' 张'));
  assert.match(x.text(),/小瓶药水 2 瓶/);assert.deepEqual(x.adopted,[d.profile]);assert.equal(x.actor().coins,71);
  assert.ok(x.requests.every(r=>r.options.adoptProfile===false));
  x.press('查看收支');await x.show(d.dragonSummon);
  assert.ok(x.text().includes('召唤用券 −'+v.cost));x.press('回看第 1 笔');assert.match(x.text(),/原单/);
  assert.equal(x.adopted.length,1);
 }
});
test('龙之召唤 · 未登记、忙碌、缺券、格满可查账，不允许越过确认，八处选项只发导航',async()=>{
 for(const patch of [{enrolled:false,team:null,morale:0,cost:7},{busy:true},{tickets:0},{full:true}]){
  const x=await open(view(patch));assert.ok(!x.btn('预览召唤')||x.btn('预览召唤').disabled);
  if(patch.enrolled===false){x.press('去找铁甲守卫');assert.equal(x.travel[0].data.destination,'guard');}
  x.press('收支与回单');await x.show(view(patch));assert.match(x.text(),/野外战斗 \+2/);
  assert.match(x.text(),/抢头尾 \+1/);assert.ok(x.requests.every(r=>!r.options.body));
 }
 const x=await open(view({tickets:0}));x.press('去得券');
 for(const [i,id] of ids.entries()){
  x.press(fields[i]);assert.deepEqual(x.travel[i],{origin,data:{type:'box-world:journey-go',rule:'dragonContest',
   destination:String(id),target:actor}});
 }
 assert.equal(x.requests.length,1);
});
test('龙之召唤 · 丢单或更新期间按原请求核对，跨日旧单与最新余额分开',async()=>{
 for(const status of [undefined,503]){
  const x=await open();await x.submit(view());const b=x.body();
  await x.fail(status,status?'DRAGON_SUMMON_PAUSE':undefined);x.press('核对原单');assert.deepEqual(x.body(),b);
  const d=settled(b);d.replayed=true;
  Object.assign(d.dragonSummon,{day:'2012-10-02',now:now+86400000,team:null,morale:0,cost:7,tickets:9,stock:1,spent:0,
   fieldEarned:7,contestEarned:0,version:14});d.profile=player(d.dragonSummon);
  await x.reply(d);
  assert.match(x.text(),/已核对原单/);assert.match(x.text(),/原单用券 4 张　6 → 2/);
  assert.match(x.text(),/当前舞龙券 9 张 · 小瓶药水 1 瓶/);assert.equal(x.adopted.length,1);
 }
});

test('龙之召唤 · 跨日撤销旧确认，士气变化和余额过期均须重读券价',async()=>{
 const v=view({now:zero+86400000-20});const x=await open(v);await x.preview(v);
 const old=x.btn('确认用 4 张券');x.tick(71);old.click();
 assert.equal(x.last().url,path);assert.ok(x.requests.every(r=>!r.options.body));
 const today=view({day:'2012-10-02',now:zero+86400000,team:null,cost:7,morale:0});
 await x.show(today);assert.match(x.text(),/新的一天/);
 const y=await open();await y.preview(view({ticket:'c'.repeat(64),morale:4,cost:3}));
 assert.ok(!y.btn('确认用 3 张券'));assert.match(y.text(),/重新预览/);
 await y.submit(view({ticket:'c'.repeat(64),morale:4,cost:3}));
 await y.fail(409,'DRAGON_SUMMON_STALE');assert.ok(!y.btn('核对原单'));
 y.press('重读券价');assert.equal(y.last().url,path);
});
test('龙之召唤 · 换人、换场、断开、关闭和延迟模块都不能提交或采纳旧结果',async()=>{
 for(const leave of [x=>x.set({account:'2222222'}),x=>x.set({scene:'4'}),x=>x.set({server:3}),
  x=>x.root.BoxDragonContest.close(),x=>x.host.BoxOnline.ready=false]){
  const x=await open();await x.submit(view());const d=settled(x.body());
  leave(x);await x.reply(d);assert.equal(x.adopted.length,0);assert.doesNotMatch(x.text(),/召来了/);
 }
 const x=await open();x.host.BoxOnline.ready=false;x.press('野外得券');x.press('仙人球');assert.equal(x.travel.length,0);
 let deliver;const late=await screen({load:()=>new Promise(ok=>deliver=ok)});
 late.root.BoxDragonContest.close();deliver(mod);await settle();assert.equal(late.requests.length,0);
});
test('龙之召唤 · 不接受错账、错人、药水不符、虚假神龙或冒领旧回单',async()=>{
 for(const corrupt of [d=>d.profile.account='2222222',d=>d.profile.revision=1,d=>d.dragonSummon.tickets++,d=>d.receipt.before++,
  d=>d.receipt.requestId=randomUUID(),d=>d.receipt.dragon='other',d=>d.profile.inventory.items.pop(),
  d=>d.receipt.reward.itemId='60040001',d=>d.receipt.reward.after++,d=>d.receipt.reward.energy=5,
  d=>d.receipt.cost=2,d=>d.dragonSummon.history=[],d=>d.dragonSummon.ticket='b']){
  const x=await open();await x.submit(view());const d=settled(x.body());
  corrupt(d);await x.reply(d);
  assert.ok(x.btn('核对原单'));assert.equal(x.adopted.length,0);
  x.press('重读收支');assert.equal(x.last().url,path);assert.equal(x.requests.filter(r=>r.options.body).length,1);
 }
});
test('龙之盛典 · 夜间得到的券已经在召唤花掉，战报与大赛页面仍能打开',async()=>{
 const x=await screen({hash:''}),c=contest();
 const me=c.me;
 const battle={me,enemy:me,outcome:'won',rounds:[{
  attack:{move:'kick',blocked:false,critical:true,damage:56},reply:null,playerHp:56,enemyHp:0}]};
 const r={action:'dragon',day,server:1,scene:'1',version:1,requestId:randomUUID(),target:'tail',at:now,team:'green',
  morale:0,tickets:1,battle};
 c.teams.green.members=1;Object.assign(c,{team:'green',joinedAt:zero+7*3600000,earned:1,tickets:0,version:2,battles:[r]});
 await x.reply({dragonContest:c});x.press('舞龙大赛');x.press('我的战报');x.press('第 1 场详情');
 assert.match(x.text(),/舞龙券余量 0 张/);x.press('去召唤');await settle();assert.equal(x.last().url,path);
});

test('龙之召唤 · 道场只认字符串药水编号，旧数字编号不能混入可用数量',async()=>{
 const x=await open();await x.submit(view());
 const d=settled(x.body());d.profile.inventory.items.push(['旧道具',60040002,3]);
 await x.reply(d);assert.match(x.text(),/小瓶药水 2 瓶/);assert.equal(x.adopted.length,1);
});

test('龙之召唤 · 旧单已离开最近十笔时只显示原回单，不把旧物品重新加入背包',async()=>{
 const x=await open();await x.submit(view());const first=settled(x.body());
 await x.fail();x.press('核对原单');
 const history=Array.from({length:10},(_,i)=>({...first.receipt,requestId:randomUUID(),version:45-i}));
 const current=view({version:46,history,spent:44,stock:3,fieldEarned:31});
 await x.reply({...first,profile:player(current),dragonSummon:current,replayed:true});
 assert.match(x.text(),/核对原单/);assert.match(x.text(),/小瓶药水 3 瓶/);
 x.press('查看收支');await x.show(current);assert.ok(x.btn('回看第 10 笔'));
 const wrong=clone(current);wrong.history[2]=wrong.history[1];x.press('刷新');await x.show(wrong);
 assert.ok(x.btn('重读收支'));assert.equal(x.adopted.length,1);
});

async function expedition(key,change=()=>{}){
 const t=expeditionStages(key)[0],scene=t.scene,id=randomUUID();
 const k=await canonical({busy:true});
 Object.assign(k,{explored:{},dojo:{},expedition:{id,scene,server:1,gate:0,status:'active',target:t,
  rules:expeditionCatalog().rules,combat:k.combat,ownedLoadout:k.loadout,turn:0,attacks:0,defends:0,playerHp:k.stamina,playerMaxHp:k.stamina,
  enemyHp:t.combat.maxHp,enemyMaxHp:t.combat.maxHp,startedAt:now,nextTurnAt:now,expiresAt:now+600000,endedAt:null,
  receipt:null,log:[],earnsTickets:scene==='boxSchool'}});
 if(scene==='boxSchool')k.campus={earned:0,available:0,steps:0,rolls:0,position:0,last:null,target:null};
 const e=setup({script:'canvas/yinwei/expedition.js',appId:'tower-app',secureRandomOnly:true,scene,search:'?area='+key});
 await e.boot({kunta:k,serverTime:now});
 assert.ok(e.button('武器攻击'),e.app.textContent);e.button('武器攻击').click();
 assert.equal(e.requests.at(-1).options.body.action,'expeditionTurn');
 const r={kind:'expedition',id:'expedition:'+id,key:t.key,areaId:t.id,scene,depth:0,outcome:'won',first:false,xpAdded:0,
  dragonTickets:{day,before:2,after:3,quantity:1}};
 Object.assign(k.expedition,{receipt:r,endedAt:now+500,status:'won',attacks:1,enemyHp:0,turn:1});
 k.revision++;k.busy=false;
 if(k.campus){
  Object.assign(k.campus,{earned:3,available:3});r.tickets={before:0,after:3,earned:3,quantity:3};
 }
 const data={kunta:k,growth:clone(r),serverTime:now+500,replayed:false};
 change(r,data);
 e.ack(e.requests.at(-1),data);await settle();return e;
}
test('龙之召唤 · 八个场外结果仅展示实际入券，校园体验券与舞龙券互不覆盖',async()=>{
 for(const key of ids){
  const e=await expedition(key),win=e.get('.exDragonTicket');
  assert.ok(win,e.app.textContent);assert.match(win.textContent,/舞龙券 \+1　当时余 3 张/);
  assert.match(e.app.textContent,/本次不再增加经验/);
  assert.doesNotMatch(e.app.textContent,/不重复发奖/);
  assert.equal(e.all('.cpTicket').length,e.profile.scene==='boxSchool'?2:1);
  win.click();assert.deepEqual(e.messages.at(-1).data,{type:'box-world:journey-go',rule:'dragonContest',
   destination:'summon',target:{account:actor.account,scene:e.profile.scene,server:1}});
  assert.equal(e.requests.filter(r=>r.options.body).length,1);
 }
});
test('龙之召唤 · 旧战报缺增量不补发，错账、跨日和其他怪物伪券不生成返回按钮',async()=>{
 const old=await expedition(1106,(r,d)=>{delete r.dragonTickets;delete d.growth.dragonTickets;});
 assert.equal(old.get('.exDragonTicket'),null);assert.match(old.app.textContent,/挑战成功/);
 // Early receipts may predate both the growth row and the receipt id.
 const legacy=await expedition(1106,(r,d)=>{delete r.id;delete r.dragonTickets;delete d.growth;});
 assert.equal(legacy.get('.exDragonTicket'),null);assert.match(legacy.app.textContent,/挑战成功/);
 for(const [key,change] of [[1106,(r,d)=>{delete r.id;delete d.growth;}],[1106,r=>r.dragonTickets.quantity=2],[1176,(r,d)=>d.growth.dragonTickets.after++],
  [1512,(r,d)=>d.kunta.expedition.startedAt-=86400000],[1242,()=>{}]]){
  const e=await expedition(key,change);assert.equal(e.get('.exDragonTicket'),null);assert.ok(e.button('重试原操作'));
 }
});

test('龙之召唤 · 落败可回城东，不显示获券或诱导补发',async()=>{
 const e=await expedition(1177,(r,d)=>{
  Object.assign(d.kunta.expedition,{status:'lost',enemyHp:15,playerHp:0});
  delete r.dragonTickets;r.outcome='lost';d.growth=clone(r);
 });
 assert.doesNotMatch(e.app.textContent,/舞龙券 \+1/);
 e.button('本场未得舞龙券 · 回城东召唤').click();
 assert.equal(e.messages.at(-1).data.destination,'summon');
});

test('龙之召唤 · 再战守卫在名单和备战都区分首胜经验和舞龙券，其他目标沿用原提示',async()=>{
 for(const key of [1072,1106,1176,1242]){
  const t=expeditionStages(key)[0],k=await canonical({busy:false});
  Object.assign(k,{busy:false,explored:{[t.key]:{firstAt:now-60000}},dojo:{energy:30,maxEnergy:100},expedition:null});
  const e=setup({script:'canvas/yinwei/expedition.js',appId:'tower-app',secureRandomOnly:true,scene:t.scene,search:'?area='+key});
  await e.boot({kunta:k,serverTime:now});
  const check=()=>{
   if(key===1242)assert.doesNotMatch(e.app.textContent,/舞龙券/);
   else assert.match(e.app.textContent,/同日同场再胜得舞龙券，不重复加经验/);
  };
  check();e.button('前往备战').click();await settle();check();
  assert.equal(e.requests.filter(r=>r.options.body).length,0);
 }
});
