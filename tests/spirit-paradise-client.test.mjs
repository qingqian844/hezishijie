import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import fixture from './helpers/tower-client-fixture.cjs';

const source=readFileSync(new URL('../public/legacy/canvas/summer-pets/paradise.js',import.meta.url),'utf8');
const start=Date.parse('2013-07-04T01:00:00Z'),day=Math.floor((start+28800000)/86400000);
function page(){
 const {document,Element,Events}=fixture.dom(),win=new Events(),host=new Events();
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 const calls=[],adopted=[],messages=[];
 for(const id of ['status','actions','pet','bar','name','ribbon','clock','trialTime','last','ordinary','envoy','stars','leave','trial','prev','next','ranking','today','yesterday','ranks','result','myPlace','practice','ladder','practiceNote','rankNote','combat','fightPage','duelRoutes','duelNote','duelSplit','duelLast','duelTotal','duelRank']){
  const button=['ordinary','envoy','stars','leave','trial','prev','next','ranking','today','yesterday','combat'].includes(id);
  const node=document.createElement(button?'button':'div');node.id=id;document.body.append(node);
 }
 const instanceId='original-instance',id='frostDrop',runId=randomUUID();
 const pet={instanceId,id,name:'冰冰小不点',level:2,location:'storage'};
 const base={account:'7121222',scene:'home',server:20,visitOwner:'7121222',revision:8,inventory:{spirits:[pet]}};
 let current=base,clock=0,timer;
 Object.assign(host,{BoxScenes:{current:'home'},postMessage:m=>messages.push(m),
  BoxAPI:{getProfile:()=>current,adopt(p){adopted.push(p);current=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,document,parent:host,location:{origin:'https://local.test'},crypto:{randomUUID},
  performance:{now:()=>clock},AbortController,setInterval:fn=>timer=fn,clearInterval:()=>{timer=null;},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,win);
 const el=id=>document.getElementById(id),find=text=>document.body.querySelectorAll('button').find(b=>b.textContent===text);
 const press=text=>{const node=find(text);assert.ok(node&&!node.disabled,text);node.onclick();return node;};
 const tick=n=>{clock+=n;timer?.();};
 function data(stage='none',mode='ordinary'){
  const rate=mode==='ordinary'?30:60,last=calls.at(-1)?.options.body;
  const run={instanceId,id,mode,rate,runId,startedAt:start,readyAt:start+60000};
  const receipt=stage==='none'?null:{action:stage,requestId:last?.requestId??randomUUID(),version:1,
   server:20,run,at:start+(stage==='start'?0:clock),
   ...stage==='collect'&&{summer:{kind:'bottles',day,amount:rate,lit:true,stars:1,source:'paradise:'+runId}}};
  const revision=stage==='none'?8:stage==='start'?9:10,profile={...base,revision};
  const paradise={account:base.account,scene:'home',server:20,revision,version:1,minute:60000,
   battles:{day,version:1,tally:{},last:null},
   board:{id:'fireflyTorch',today:{day,rows:[],mine:null},yesterday:{day:day-1,rows:[],mine:null},
    last:null,space:true,ready:false,eggId:null},
   rates:{ordinary:30,envoy:60},until:start+3600000,active:stage==='start'?run:null,last:receipt,
   pets:[{...pet,busy:stage==='start',exhausted:false}],claimed:true,egg:false,released:false};
  return {paradise,profile,serverTime:start+clock,...last&&{receipt:structuredClone(receipt),replayed:false}};
 }
 async function reply(result){
  const call=calls.at(-1);assert.equal(call.options.adoptProfile,false);
  if(result)call.resolve(result);else call.reject(Error('offline'));
  await new Promise(resolve=>setImmediate(resolve));
 }
 return {calls,adopted,messages,el,find,press,data,host,reply,tick};
}

test('吉祥仙境 · 先去小屋，不能替人选宠、孵化或领密使体验',async()=>{
 for(const [caseId,goal,label] of [['missing','summerPet','去领冰冰小不点'],['egg','summerPet','去小屋孵化'],
   ['released','petBag','查看精灵图鉴'],['pass','trial'],['stars','stars']]){
  const {data,reply,press,el,calls,messages,find}=page();
  const x=data(),v=x.paradise;v.pets=[];v.until=null;
  v.egg=caseId==='egg';v.released=caseId==='released';await reply(x);
  assert.ok(!find('开始修炼'));assert.equal(el('envoy').disabled,true);
  if(label)press(label);else el(goal).onclick();
  assert.equal(messages[0].rule,'paradise');assert.equal(messages[0].destination,goal);
  assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/spirits/paradise');
 }
});

test('吉祥仙境 · 两档均需真实等待，结束时不自动收取。双击、丢包、重读不多发',async()=>{
 for(const mode of ['ordinary','envoy']){
  const {data,reply,find,press,el,calls,messages,tick}=page(),amount=mode==='ordinary'?30:60;
  await reply(data());el(mode).onclick();
  press('开始修炼');press('再想想');assert.equal(calls.length,1);
  press('开始修炼');const yes=press('确认修炼');yes.onclick();
  assert.equal(calls.length,2);const ask=calls[1].options.body;assert.equal(ask.mode,mode);
  assert.deepEqual(Object.keys(ask).sort(),['action','confirmed','expectedRevision','instanceId','mode','requestId','server','version']);
  await reply(data('start',mode));press('退出本轮');press('再想想');
  tick(59999);const take='收取 '+amount+' 个奶瓶';
  assert.ok(!find(take));assert.equal(el('clock').textContent,'还需 1 秒');
  tick(1);assert.ok(find(take));assert.equal(calls.length,2);
  const collect=press(take);collect.onclick();assert.equal(calls.length,3);
  assert.deepEqual(Object.keys(calls[2].options.body).sort(),['action','confirmed','requestId','runId','server','version']);
  const result=data('collect',mode);
  if(mode==='envoy'){
   await reply(null);press('核对修炼记录');assert.equal(calls[3].options.body,undefined);
  }
  await reply(result);assert.match(el('status').textContent,/点亮第 1 颗活跃星/);
  assert.equal(calls.filter(r=>r.options.method==='POST').length,2);
  el('stars').onclick();assert.equal(messages[0].destination,'stars');
 }
});

test('吉祥仙境 · 过期体验、错误人物、虚假单据与半途切号都不能显示成功',async()=>{
 for(const change of [x=>x.profile.visitOwner='else',x=>x.paradise.revision--,x=>x.profile.server++,
  x=>x.paradise.rates.envoy=100,x=>x.paradise.pets[0].level=100,x=>x.paradise.active.readyAt--,
  x=>x.paradise.last.run.rate=60,x=>x.paradise.pets[0].busy=false]){
  const {data,reply,find,adopted}=page();const x=data('start');change(x);
  await reply(x);assert.ok(find('重新读取'));assert.equal(adopted.length,0);
 }
 const e=page(),x=e.data();x.paradise.until=start+60000;await e.reply(x);
 e.el('envoy').onclick();e.press('开始修炼');e.tick(1);assert.equal(e.el('envoy').disabled,true);
 assert.ok(!e.find('确认修炼'));assert.equal(e.calls.length,1);
 for(const change of [x=>x.receipt.summer.amount++,x=>x.receipt.summer.source='unrelated',
  x=>x.receipt.summer.stars=40,x=>x.receipt.requestId=randomUUID(),x=>x.receipt.at--,null]){
  const {data,reply,find,press,host,adopted,calls,tick}=page();await reply(data('start'));tick(60000);
  press('收取 30 个奶瓶');const result=data('collect');
  if(change)change(result);else{host.BoxScenes.current='1';host.emit('box:scenechanged');}
  await reply(result);assert.equal(adopted.length,1);
  if(change)assert.ok(find('核对修炼记录'));else assert.equal(calls.at(-1).options.signal.aborted,true);
 }
});

function winning(e){
 const data=e.data(),v=data.paradise;
 v.board.yesterday={day:day-1,rows:[{name:'灯火',place:1,amount:60,mine:false},
  {name:'我的精灵',place:2,amount:30,mine:true}],mine:{place:2,amount:30}};
 v.board.ready=true;
 return data;
}

test('精灵达人 · 昨日榜取消不发请求，丢失领蛋响应只查一次，带原蛋编号去孵化箱',async()=>{
 const e=page(),{el,reply,press,calls,messages}=e;
 await reply(winning(e));el('ranking').onclick();await reply(winning(e));
 assert.equal(el('ranks').children.length,2);assert.match(el('myPlace').textContent,/第 2 名/);
 assert.equal(el('yesterday').getAttribute('aria-pressed'),'true');
 press('领取精灵蛋');press('再想想');assert.equal(calls.length,2);
 el('today').onclick();press('去昨日榜领奖');
 press('领取精灵蛋');const claim=press('确认领蛋');claim.onclick();
 const ask=calls.at(-1).options.body;
 assert.deepEqual(Object.keys(ask).sort(),['action','confirmed','day','expectedRevision','requestId','server','version']);
 assert.equal(ask.action,'prize');assert.equal(ask.day,day-1);
 await reply(null);assert.equal(calls.length,3);press('核对领奖记录');
 assert.equal(calls.at(-1).options.method,undefined);
 const result=winning(e),b=result.paradise.board,eggId=randomUUID();
 result.profile.revision=result.paradise.revision=9;
 b.last={...ask,id:'fireflyTorch',eggId,amount:30,place:2,at:start};b.eggId=eggId;b.ready=false;
 await reply(result);assert.match(el('status').textContent,/已领取萤火虫手电/);
 assert.ok(!e.find('领取精灵蛋'));assert.equal(calls.filter(c=>c.options.method==='POST').length,1);
 press('去孵化箱');assert.equal(messages[0].destination,'fireflyEgg');assert.equal(messages[0].eggId,eggId);
});

test('精灵达人 · 错日、越级、伪造数量及错误蛋收据不打开领奖或显示成功',async()=>{
 for(const change of [b=>b.yesterday.day--,b=>b.yesterday.mine.place=11,b=>b.yesterday.mine.amount=36,
  b=>b.yesterday.rows[1].place=3,b=>b.yesterday.rows[1].amount=300,b=>b.yesterday.rows[0].mine=true,
  b=>b.eggId='broken',b=>b.space=false]){
  const e=page(),data=winning(e);change(data.paradise.board);
  await e.reply(data);assert.equal(e.el('ranking').disabled,true);assert.ok(e.find('重新读取'));
 }
 for(const change of [r=>r.place=11,r=>r.day--,r=>r.id='frostDrop',r=>r.requestId=randomUUID()]){
  const e=page();await e.reply(winning(e));e.el('ranking').onclick();await e.reply(winning(e));
  e.press('领取精灵蛋');e.press('确认领蛋');
  const x=winning(e),b=x.paradise.board;
  x.profile.revision=x.paradise.revision=9;
  b.last={...e.calls.at(-1).options.body,id:'fireflyTorch',eggId:randomUUID(),amount:30,place:2,at:start};
  b.eggId=b.last.eggId;b.ready=false;x.receipt=structuredClone(b.last);x.replayed=false;change(x.receipt);
  await e.reply(x);assert.ok(e.find('核对领奖记录'));assert.equal(e.adopted.length,0);
  assert.equal(e.find('去孵化箱'),undefined);
 }
});

test('精灵达人 · 可选第二只萤火虫手电，刷新后仍按修炼中的实例显示，活动榜跨零点取消旧确认',async()=>{
 const e=page(),{el,press,reply,calls}=e;
 function two(on){
  const x=on?e.data('start'):winning(e),v=x.paradise;
  const fly={id:'fireflyTorch',name:'萤火虫手电',instanceId:'second-instance',level:1,location:'storage'};
  x.profile.inventory.spirits.push(fly);v.pets.push({...fly,busy:on,exhausted:false});
  if(on){
   v.pets[0].busy=false;v.active.id=fly.id;v.active.instanceId=fly.instanceId;
   x.receipt.run=structuredClone(v.active);
  }
  return x;
 }
 await reply(two(false));el('next').onclick();assert.match(el('name').textContent,/萤火虫手电/);
 press('开始修炼');press('确认修炼');assert.equal(calls.at(-1).options.body.instanceId,'second-instance');
 await reply(two(true));assert.equal(el('next').hidden,true);assert.match(el('pet').src,/fireflyTorch/);
 assert.match(el('name').textContent,/萤火虫手电/);
 const other=page();await other.reply(winning(other));other.el('ranking').onclick();await other.reply(winning(other));
 other.press('领取精灵蛋');other.tick(86400000);
 assert.ok(!other.find('确认领蛋'));assert.equal(other.calls.length,3);assert.equal(other.calls.at(-1).options.body,undefined);
});

test('精灵达人 · 战斗收集按胜利日汇总并导航，战斗与修炼两项合计不得超过奶瓶榜实收',async()=>{
 for(const battle of ['course','mirror','friendship','mino']){
  const x=page(),p=x.data(),v=p.paradise,b=v.battles;
  b.tally[battle]={wins:1,amount:3};
  b.last={battle,level:1,opponent:2,amount:3,at:start,fightId:randomUUID()};
  v.board.today={day,rows:[{place:1,name:'小香瓜',mine:true,amount:33}],mine:{place:1,amount:33}};
  await x.reply(p);x.el('combat').onclick();await x.reply(p);
  assert.equal(x.el('duelSplit').textContent,'战斗 3 个　·　仙境 30 个');
  assert.match(x.el('duelLast').textContent,/我方 1 级　对手 2 级/);
  const buttons=x.el('duelRoutes').querySelectorAll('button');
  assert.equal(buttons.length,4);
  buttons.find(el=>el.dataset.kind===battle).onclick();
  assert.equal(x.messages.at(-1).destination,battle);
  assert.ok(x.calls.every(q=>!q.options.body));
 }
 for(const invalidate of [
  b=>b.day--,b=>b.last.opponent++,b=>b.last.battle='tower',b=>b.last.at++,
  b=>b.tally.mirror.wins=0,b=>b.tally.mirror.amount=4,b=>b.last=null
 ]){
  const x=page(),p=x.data(),v=p.paradise,b=v.battles;
  b.tally.mirror={wins:1,amount:2};
  b.last={battle:'mirror',level:1,opponent:1,amount:2,at:start,fightId:randomUUID()};
  v.board.today={day,rows:[{place:1,name:'小香瓜',mine:true,amount:2}],mine:{place:1,amount:2}};
  invalidate(b);await x.reply(p);assert.ok(x.find('重新读取'));assert.equal(x.el('combat').disabled,true);
  assert.equal(x.adopted.length,0);assert.equal(x.messages.length,0);
 }
});

test('精灵达人 · 战斗页切到奶瓶榜或按返回修炼。留在页面跨零点仅重读一次',async()=>{
 const x=page();await x.reply(x.data());
 x.el('combat').onclick();await x.reply(x.data());
 assert.equal(x.el('practice').hidden,true);assert.equal(x.el('fightPage').hidden,false);
 x.press('查看奶瓶榜');await x.reply(x.data());
 assert.equal(x.el('ladder').hidden,false);assert.equal(x.el('fightPage').hidden,true);
 x.el('combat').onclick();await x.reply(x.data());
 assert.equal(x.el('ladder').hidden,true);x.el('combat').onclick();
 assert.equal(x.el('practice').hidden,false);
 x.el('combat').onclick();await x.reply(x.data());const n=x.calls.length;
 x.tick(86400000);x.tick(250);assert.equal(x.calls.length,n+1);assert.ok(!x.calls.at(-1).options.body);
});
