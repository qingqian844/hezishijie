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
 for(const id of ['status','actions','pet','bar','name','ribbon','clock','trialTime','last','ordinary','envoy','stars','leave','trial','prev','next']){
  const button=['ordinary','envoy','stars','leave','trial','prev','next'].includes(id);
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
