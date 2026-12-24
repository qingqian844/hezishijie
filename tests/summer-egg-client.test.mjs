import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {randomUUID} from 'node:crypto';
import fixture from './helpers/tower-client-fixture.cjs';

const source=readFileSync(new URL('../public/legacy/canvas/summer-pets/ice.js',import.meta.url),'utf8');
function page(){
 const {document,Element,Events}=fixture.dom(),win=new Events(),host=new Events(),calls=[],adopted=[],messages=[];
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 for(const id of ['leave','actions','status']){
  const el=document.createElement(id==='leave'?'button':'div');el.id=id;document.body.append(el);
 }
 const base={account:'7001001',visitOwner:'7001001',server:20,revision:2,scene:'spiritRoom'};
 let current=base;
 Object.assign(host,{BoxScenes:{current:base.scene},postMessage:m=>messages.push(m),
  BoxAPI:{getProfile:()=>current,adopt:p=>{adopted.push(p);current=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,document,parent:host,crypto:{randomUUID},AbortController,location:{origin:'https://local.test'},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,win);
 const find=name=>document.body.querySelectorAll('button').find(e=>e.textContent===name);
 const press=name=>{const b=find(name);assert.ok(b&&!b.disabled,name);b.onclick();return b;};
 const data=(mode='free')=>{
  const id='frostDrop',serverTime=1400000000000,body=calls.find(c=>c.options.body)?.options.body;
  const claimed=['waiting','hatched','running','complete'].includes(mode)?{id,eggId:'ice-01',server:20,
   requestId:body?.requestId??randomUUID(),expectedRevision:2,claimedAt:serverTime-10000}:null;
  const starter=mode==='new',hatched=mode==='hatched';
  const eggs=claimed&&!hatched?[{id,eggId:claimed.eggId,starter:false,manual:true,
    startedAt:mode==='waiting'?null:serverTime-3000,readyAt:mode==='waiting'?null:serverTime+2000,ready:mode==='complete'}]:[];
  return {serverTime,profile:{...base,revision:claimed?3:2},
   spirits:{summerEgg:{id,starter,space:mode!=='full',claimed},canChooseStarter:starter,eggs,
    owned:hatched?[{id}]:[],discovered:hatched?[id]:[]},...claimed&&{claimed:{...claimed},replayed:false}};
 };
 async function reply(payload){
  const c=calls.at(-1);assert.equal(c.options.adoptProfile,false);
  if(!payload)c.reject(Error('offline'));else c.resolve(payload);await new Promise(resolve=>setImmediate(resolve));
 }
 return {data,calls,adopted,messages,press,find,host,reply};
}

test('暑期蛋 · 先选、满仓、孵化中、已取回各自打开正确入口，不会替玩家操作',async()=>{
 for(const [mode,label,code] of [['new','选初始精灵蛋','starter'],['full','去精灵仓库','storage'],
   ['waiting','去孵化箱','eggs'],['running','去孵化箱','eggs'],['complete','去孵化箱','eggs'],['hatched','查看精灵图鉴','album']]){
  const {data,press,find,reply,calls,messages}=page();
  await reply(data(mode));assert.equal(find('免费领取'),undefined);press(label);
  assert.equal(messages[0].rule,'summerEgg');assert.equal(messages[0].destination,code);
  assert.equal(calls.length,1);assert.equal(calls[0].url,'/api/spirits');
 }
});

test('暑期蛋 · 拒绝访客和错站数据，回执缺少本人这枚蛋、来源或领取时间时只能重读',async()=>{
 const changes=[o=>o.spirits.summerEgg.id='iceCone',o=>o.profile.visitOwner='friend',
  o=>o.profile.server=1,o=>o.profile.revision=1,o=>o.spirits.summerEgg.space=1,
  o=>o.spirits.summerEgg.claimed.claimedAt=o.serverTime+1,o=>o.spirits.eggs=[],
  o=>o.spirits.eggs[0].starter=true,o=>o.spirits.eggs[0].id='iceBeard',o=>delete o.spirits.summerEgg.claimed];
 for(const change of changes){
  const {data,reply,find,adopted}=page();const x=data('waiting');change(x);await reply(x);
  assert.ok(find('重新读取'));assert.equal(find('免费领取'),undefined);assert.equal(adopted.length,0);
 }
});

test('暑期蛋 · 取消不提交，双击一次，丢包或错单只查回原记录，离场中止',async()=>{
 for(const mode of ['ok','lost','bad','old','started','left','wrongId']){
  const {data,reply,press,host,messages,adopted,calls}=page();
  await reply(data());press('免费领取');press('再想想');assert.equal(calls.length,1);
  press('免费领取');const yes=press('确认领取');yes.onclick();
  assert.equal(calls.length,2);const post=calls[1];assert.equal(post.url,'/api/spirits/action');
  assert.equal(post.options.body.action,'claimSummerEgg');
  assert.deepEqual(Object.keys(post.options.body).sort(),['action','confirmed','expectedRevision','requestId','server']);
  const result=data(mode==='started'?'running':'waiting');
  if(mode==='bad')result.claimed.eggId='someone';
  if(mode==='wrongId')result.claimed.requestId=result.spirits.summerEgg.claimed.requestId=randomUUID();
  if(mode==='old')result.profile.revision=2;
  if(mode==='left'){host.BoxScenes.current='1';host.emit('box:scenechanged');}
  await reply(mode==='lost'?null:result);
  if(mode==='left'){
   assert.equal(post.options.signal.aborted,true);assert.equal(adopted.length,0);
   assert.equal(messages[0].type,'box-world-close-game');continue;
  }
  if(mode!=='ok'){
   assert.equal(adopted.length,0);press('核对领取记录');assert.equal(calls[2].options.body,undefined);
   await reply(data('waiting'));
  }
  assert.equal(adopted.length,1);press('去孵化箱');assert.equal(messages[0].destination,'eggs');
  assert.equal(calls.filter(c=>c.options.method==='POST').length,1);
 }
});
