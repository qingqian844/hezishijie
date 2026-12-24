import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import fixture from './helpers/tower-client-fixture.cjs';
import {school} from './helpers/spirit-retreat.mjs';

const load=ext=>readFileSync(new URL('../public/legacy/canvas/summer-pets/retreat.'+ext,import.meta.url),'utf8');
const markup=load('html'),source=load('js'),duration=600000;
function page(s,{owner=true}={}){
 const {document,Element,Events}=fixture.dom(),win=new Events(),host=new Events();
 Object.defineProperty(Element.prototype,'parentElement',{get(){return this.parentNode;}});
 for(const [,tag,id] of markup.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"/g)){
  const node=document.createElement(tag);node.id=id;document.body.append(node);
 }
 const calls=[],adopted=[],messages=[];
 let timer,current=s.a.profile();
 if(!owner)current.visitOwner='somebody-else';
 Object.assign(host,{BoxScenes:{current:'spiritRoom'},postMessage:m=>messages.push(m),
  BoxAPI:{getProfile:()=>current,adopt(p){adopted.push(p);current=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,document,parent:host,location:{origin:'https://local.test'},crypto:{randomUUID},
  performance:{now:s.now},AbortController,setInterval:fn=>timer=fn,clearInterval:()=>{timer=null;},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,win);
 const el=id=>document.getElementById(id),find=text=>document.body.querySelectorAll('button').find(b=>b.textContent===text);
 const press=text=>{const node=find(text);assert.ok(node&&!node.disabled,text);node.click();return node;};
 const tick=n=>{s.tick(n);timer?.();};
 function result(){
  const {options,url}=calls.at(-1);
  assert.equal(options.adoptProfile,false);
  assert.equal(url,'/api/spirits/retreat'+(options.body?'/action':''));
  return options.body?s.post(options.body):s.store.getSpiritRetreat(s.account,s.context);
 }
 async function reply(data=result()){
  const call=calls.at(-1);
  if(data)call.resolve(structuredClone(data));else call.reject(Error('offline'));
  await new Promise(resolve=>setImmediate(resolve));
 }
 return {calls,adopted,messages,el,find,press,host,win,reply,result,tick};
}

test('小屋仙境 · 普通和密使两种仙境分别按整分钟计奶瓶，取消确认到点会变成手动接回，断线重查原单',async t=>{
 for(const premium of [false,true]){
  const s=school(t),ice=s.ice();
  if(premium)s.trial();
  const {el,press,calls,reply,result,tick,find,adopted}=page(s);
  await reply();
  if(!el('name').textContent.includes('冰冰小不点'))el('next').onclick();
  if(premium)el('envoy').onclick();
  const n=premium?600:300;
  assert.ok(el('earn').textContent.includes(String(n)));
  press('开始吸收');press('再想想');assert.equal(calls.length,1);
  press('开始吸收');const yes=press('确认进入');yes.click();assert.equal(calls.length,2);
  assert.equal(calls.at(-1).options.body.instanceId,ice);
  await reply();assert.equal(el('takePet').disabled,true);assert.equal(el('next').hidden,true);
  tick(duration-1);press('中途退出');assert.ok(find('确认退出'));
  tick(1);assert.ok(!find('确认退出'));assert.equal(el('takePet').disabled,false);
  assert.equal(calls.length,2);el('takePet').onclick();
  const receipt=result().receipt;assert.equal(receipt.summer.amount,n);await reply(null);
  press('重试原操作');assert.deepEqual(calls[2].options.body,calls[3].options.body);
  await reply();assert.equal(s.stars().bottles,n);assert.equal(s.receipts(),2);
  assert.match(el('name').textContent,/冰冰小不点 · Lv2/);
  assert.ok(el('earn').textContent.startsWith('下轮可得')&&el('earn').textContent.endsWith('+'+n));
  assert.equal(adopted.length,2);assert.equal(el('balance').textContent,'灵气 100');
  assert.equal(el('draw').disabled,false);
 }
});

test('小屋仙境 · 中奖和未中都核对最新回执，重查不重复扣费，取蛋后不再显示可领取',async t=>{
 const s=school(t);
 for(let i=0;i<2;i++){s.post(s.request());s.tick(duration);s.post(s.request('take'));}
 const {el,press,reply,result,calls,adopted,find,messages}=page(s);
 await reply();el('draw').onclick();press('再想想');assert.equal(calls.length,1);
 el('draw').onclick();press('确认抽奖');
 const winner=result(),eggId=winner.receipt.eggId;
 winner.receipt.eggId=randomUUID();
 await reply(winner);assert.equal(adopted.length,0);assert.ok(!find('去孵化箱'));
 press('重试原操作');await reply();assert.ok(find('去孵化箱'));assert.equal(el('balance').textContent,'灵气 100');
 s.roll(1);el('draw').onclick();press('确认抽奖');
 const miss=result();miss.retreat.prize.eggId=randomUUID();
 await reply(miss);assert.equal(adopted.length,1);press('重试原操作');await reply();
 assert.equal(s.calls(),2);assert.equal(s.read().balance,0);assert.match(el('hint').textContent,/没有抽中/);
 press('去孵化箱');assert.equal(messages[0].eggId,eggId);assert.equal(messages[0].destination,'egg');
 s.pet({action:'startHatch',eggId});s.tick(5000);s.pet({action:'hatch',eggId});
 const again=page(s);await again.reply();assert.equal(again.find('去孵化箱'),undefined);
});

test('小屋仙境 · 拒绝其他访客、错误时长和跨精灵回执，关闭或切换场景后迟到的资料不接管页面',async t=>{
 const s=school(t),foreign=page(s,{owner:false});
 assert.equal(foreign.calls.length,0);assert.match(foreign.el('hint').textContent,/自己/);
 const {press,result,reply,el,adopted}=page(s);
 for(const invalidate of [v=>v.duration--,v=>v.pets[0].bottles=true,v=>v.pets.push(v.pets[0]),
  v=>v.pets[0].id='unknown',v=>v.server=8,v=>v.cost=1,v=>v.chances=1]){
  const data=result();invalidate(data.retreat);await reply(data);assert.equal(el('draw').disabled,true);press('重新读取');
 }
 await reply();press('开始吸收');press('确认进入');
 const x=structuredClone(result());x.retreat.last.run.mode='envoy';
 await reply(x);assert.equal(adopted.length,0);
 press('重试原操作');await reply();assert.equal(adopted.length,1);
 const active=page(s);await active.reply();active.tick(duration);active.press('接回精灵');
 const data=active.result();active.host.BoxScenes.current='home';active.host.emit('box:scenechanged');
 assert.equal(active.calls.at(-1).options.signal.aborted,true);
 await active.reply(data);assert.equal(active.adopted.length,0);
 assert.equal(active.messages[0].type,'box-world-close-game');
 const closed=page(s);closed.win.emit('pagehide');assert.ok(closed.calls[0].options.signal.aborted);
 await closed.reply();assert.equal(closed.messages.length,0);
});

test('小屋仙境 · 体验时间不足十分钟须重新选择，院子和仓库只发导航',async t=>{
 const s=school(t),end=s.trial(),x=page(s);
 await x.reply();x.tick(end-s.now()-duration);x.el('envoy').onclick();
 assert.equal(x.el('envoy').getAttribute('aria-pressed'),'true');
 x.press('开始吸收');x.tick(1);
 assert.equal(x.el('envoy').disabled,true);assert.ok(!x.find('确认进入'));
 x.el('yard').onclick();assert.equal(x.messages[0].destination,'yard');
 assert.equal(x.calls.length,1);assert.equal(s.receipts(),0);
 s.pet({action:'store',instanceId:s.starter});
 const y=page(s);await y.reply();y.press('去精灵仓库');assert.equal(y.messages[0].destination,'storage');
 assert.equal(y.calls.length,1);assert.equal(s.receipts(),0);
});
