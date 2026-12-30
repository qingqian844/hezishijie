import assert from 'node:assert/strict';
import test from 'node:test';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import fixture from './helpers/tower-client-fixture.cjs';
import {createBankInterest} from '../server/bank-interest.mjs';

const url='/api/bank/interest',day=86400000,maxBalance=1000000000;
const file=f=>readFileSync(new URL('../public/legacy/canvas/mall/atm/'+f,import.meta.url),'utf8');
const html=file('index.html');
function bank(t,{account='7210041',coins=10000,bankCoins=2500}={}){
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec('CREATE TABLE users(account TEXT PRIMARY KEY) STRICT');
 db.prepare('INSERT INTO users VALUES(?)').run(account);
 const state={account,coins,bankCoins,server:1,scene:'bank',revision:1,outfit:{},inventory:{items:[],caps:[]},name:'蓝云'};
 const ctx={sessionId:'first'};
 let now=Date.UTC(2026,11,27,1,30,0),tick=ms=>now+=ms;
 const profile=()=>structuredClone(state),persist=p=>{p.revision++;Object.assign(state,p);};
 const service=createBankInterest({db,transaction:fn=>fn(),requireProfile:profile,persist,now:()=>now,maxBalance,
  getLiveActor:()=>({scene:state.scene,server:state.server}),isDeploymentDraining:()=>false});
 const read=()=>service.getBankInterest(account,ctx);
 const act=body=>service.bankInterestAction(account,structuredClone(body),ctx);
 const transfer=(action,n)=>{
  const p=profile();service.transfer(p,action,n);
  const delta=action==='deposit'?n:-n;p.coins-=delta;p.bankCoins+=delta;persist(p);return {profile:p};
 };
 return {state,profile,read,act,transfer,tick,now:()=>now,login(server){state.server=server;ctx.sessionId=randomUUID();}};
}

async function atm(x,{cache=new Map(),room='bank',synced=true}={}){
 const {document,Events,Element}=fixture.dom(),win=new Events(),root=new Events(),calls=[],published=[];
 let host={...x.profile(),scene:room},local=null,closed=0,id=0;
 const timers=new Map(),origin='https://local.test',src='canvas/mall/atm/index.html';
 const parent=fixture.dom(),holder=parent.document.body,frame=parent.document.createElement('iframe');
 holder.id='game2';holder.append(frame);frame.setAttribute('src',src);
 Object.assign(frame,{ownerDocument:parent.document,isConnected:true});
 Object.assign(parent.document,{documentElement:holder,getElementById:k=>k==='game2'?holder:null,
  querySelector:s=>s==='#game2 iframe'&&frame.isConnected?frame:null});
 const online={ready:true,sceneEpoch:'1:1',room:{scene:room,server:host.server,owner:room==='home'?host.account:''}};
 if(synced)online.ensureSceneProfile=async o=>{assert.ok(o.isCurrent());return host;};
 Object.assign(root,{location:{origin,href:origin+'/legacy/game.html'},document:parent.document,parent:root,
  BoxAPI:{getProfile:()=>host},BoxScenes:{current:room},BoxOnline:online,
  methods:{closeFrame:()=>{closed++;frame.isConnected=false;}},
  postMessage(m){if(m.profile){host=m.profile;root.emit('box:profile');published.push(m.profile);}}});
 document.querySelectorAll=s=>document.body.querySelectorAll(s);
 const el=id=>document.getElementById(id);
 for(const id of ['panel','interestDesk','accountName','cash','savings','tip','instruction','amount','interestKey']){
  const e=new Element(id==='interestKey'?'button':'div');e.id=id;e.hidden=id.startsWith('interest');
  (id==='panel'||id==='interestDesk'?document.body:el('panel')).append(e);
 }
 const storage={getItem:key=>cache.get(key),setItem:(key,value)=>cache.set(key,value),removeItem:key=>cache.delete(key)};
 Object.assign(win,{document,parent:root,window:win,location:{origin,href:origin+'/legacy/'+src},frameElement:frame,
  crypto:{randomUUID},performance:{now:x.now},URL,AbortController,sessionStorage:storage,
  setTimeout:fn=>{timers.set(++id,fn);return id;},clearTimeout:n=>timers.delete(n),
  BoxAPI:{getProfile:()=>local,adopt(p){local=p;win.emit('box:profile');},
   request:(path,options)=>new Promise((resolve,reject)=>calls.push({path,options,body:options.body,resolve,reject}))}});
 vm.createContext(win);frame.contentWindow=vm.runInContext('window',win);
 assert.ok(html.indexOf('interest.js')>=0&&html.indexOf('atm.js')>html.indexOf('interest.js'));
 for(const path of ['interest.js','atm.js'])vm.runInContext(file(path),win,{filename:path});
 await fixture.settle();
 const last=()=>calls.at(-1);
 async function ack(value){
  const q=last();assert.equal(q.options.adoptProfile,false);assert.ok(!q.done,'a fresh request');q.done=true;
  if(value instanceof Error)q.reject(value);
  else if(value!==undefined)q.resolve(value);
  else if(q.path==='/api/session')q.resolve({profile:host});
  else if(q.path==='/api/bank')q.resolve(x.transfer(q.body.action,q.body.amount));
  else if(q.path===url+'/action'){
   try{q.resolve(x.act(q.body));}catch(e){q.reject(e);}
  }else{assert.equal(q.path,url);assert.equal(q.body,undefined);q.resolve(x.read());}
  await fixture.settle();
 }
 assert.equal(last()?.path,'/api/session');await ack();
 const desk=el('interestDesk'),key=el('interestKey');
 const find=label=>desk.querySelectorAll('button').find(b=>b.textContent===label);
 const press=label=>{const b=find(label);assert.ok(b&&!b.disabled,label+' in '+desk.textContent);b.onclick();return b;};
 const open=async(value)=>{assert.ok(!key.hidden);key.onclick();assert.equal(last().path,url);await ack(value);};
 const digit=k=>el('panel').emit('click',{target:{closest:()=>({dataset:{k}})}});
 function advance(ms){x.tick(ms);for(const [id,fn]of [...timers]){timers.delete(id);fn();}}
 return {el,desk,key,find,press,open,digit,advance,last,ack,calls,win,root,frame,online,published,timers,
  hostChange(p){host={...host,...p};root.emit('box:profile');},closes:()=>closed};
}

test('城东银行 ATM · 打开和取消均不激活旧本金，旧款起息不动原存款，键盘与计息页互斥',async t=>{
 const x=bank(t),u=await atm(x);
 assert.deepEqual(u.calls.map(q=>q.path),['/api/session']);
 u.digit('2');await u.open();
 assert.equal(x.read().interest.version,0);assert.equal(x.state.revision,1);
 assert.match(u.desk.textContent,/本机单利.*每天千分之一/);assert.ok(u.find('取息').disabled);
 u.press('旧款起息');assert.match(u.desk.textContent,/2500 盒币旧存款.*过去的时间不补计/);
 u.digit('ok');u.win.emit('keydown',{key:'Enter'});u.win.emit('keydown',{key:'Escape'});
 assert.equal(u.calls.length,2);assert.ok(!u.find('确认起息'));
 u.press('旧款起息');u.press('再想想');assert.equal(u.calls.length,2);
 u.press('旧款起息');const b=u.press('确认起息');b.onclick();
 assert.equal(u.calls.length,3);assert.equal(u.last().body.action,'start');assert.equal(u.last().body.amount,2500);
 await u.ack();
 assert.equal(x.state.revision,1);assert.equal(x.read().interest.earning,2500);
 assert.equal(x.state.coins,10000);assert.match(u.desk.textContent,/本次回单.*旧款起息/);
 assert.ok(!u.find('旧款起息'));assert.equal(u.timers.size,1);
 u.advance(day/2);assert.match(u.desk.textContent,/已到预计时间/);
 assert.equal(u.calls.length,3);u.press('刷新存单');await u.ack();
 assert.match(u.desk.textContent,/待领利息 · 盒币1.*已积 25%/);
 u.press('返回存取');assert.ok(u.desk.hidden);assert.equal(u.timers.size,0);
 assert.equal(u.el('amount').textContent,'2');u.digit('ok');await u.ack();assert.equal(u.last().path,'/api/bank');
 await u.ack();assert.equal(x.read().interest.earning,2502);
});

test('新存款直接起息。确认期间跨过整数仍按原报价取入随身，不改存款且余数保留',async t=>{
 const x=bank(t,{coins:2000,bankCoins:0}),u=await atm(x);
 for(const k of ['1','0','0','0','ok'])u.digit(k);
 await u.ack();await u.ack();u.advance(day*1.5);await u.open();
 assert.equal(u.find('旧款起息'),undefined);assert.equal(x.read().interest.whole,1);
 u.press('取息');u.advance(day);assert.match(u.desk.textContent,/领取 1 盒币利息/);
 const b=u.press('确认取息');b.onclick();
 assert.equal(u.last().body.amount,1);await u.ack();
 assert.match(u.desk.textContent,/随身 1000 → 1001.*待领 2 → 1.*实收 1/);
 assert.equal(x.read().interest.remainder,day*500);assert.equal(u.published.at(-1).coins,1001);
 u.press('返回存取');assert.equal(u.el('cash').textContent,'1001');assert.equal(u.el('savings').textContent,'1000');
});

test('失联、关闭后重开和跨站核单。只读原单与当前余额并存，不把历史回单当最新余额',async t=>{
 const cache=new Map(),x=bank(t,{bankCoins:0});x.transfer('deposit',2000);x.tick(day);
 const u=await atm(x,{cache});await u.open();u.press('取息');u.press('确认取息');
 const body=u.last().body,first=x.act(body),oldCash=first.profile.coins;
 assert.equal(cache.size,1);assert.ok(![...cache.values()][0].includes(body.ticket));
 await u.ack(Error('模拟断线'));assert.ok(!u.find('取息'));assert.ok(u.find('核对原单'));
 u.press('关闭 ATM');assert.equal(u.closes(),1);
 x.login(19);x.tick(day);
 const other=bank(t,{account:'7210042'});
 const peer=await atm(other,{cache});assert.equal(peer.key.textContent,'存款计息');
 await peer.open();assert.ok(!peer.find('核对原单'));peer.press('关闭 ATM');
 const next=x.read().interest;
 x.act({...body,server:19,version:next.version,ticket:next.ticket,amount:next.claimable,requestId:randomUUID()});
 const v=await atm(x,{cache});assert.equal(v.key.textContent,'核对计息单');
 await v.open();assert.ok(!v.find('取息'));v.press('核对原单');
 assert.deepEqual(structuredClone(v.last().body),{action:'check',owner:body.owner,requestId:body.requestId});
 await v.ack();assert.equal(cache.size,0);assert.match(v.desk.textContent,/已核对原单/);
 assert.match(v.desk.textContent,/本次回单.*第 1 站/);assert.equal(v.el('cash').textContent,String(oldCash+2));
 assert.equal(x.read().interest.whole,0);assert.ok(v.find('取息').disabled);
});

test('查无单不补交。手动刷新再决定，钱包已满或部分领取均保留余数',async t=>{
 const x=bank(t,{coins:maxBalance,bankCoins:9000}),u=await atm(x);
 await u.open();u.press('旧款起息');u.press('确认起息');await u.ack(Error('未送达'));
 u.press('核对原单');await u.ack();assert.match(u.desk.textContent,/暂未查到/);
 assert.equal(x.read().interest.version,0);assert.ok(!u.find('旧款起息'));
 u.press('刷新存单');await u.ack();u.press('旧款起息');u.press('确认起息');await u.ack();
 u.advance(day);u.press('刷新存单');await u.ack();assert.equal(x.read().interest.whole,9);
 assert.ok(u.find('取息').disabled);assert.match(u.desk.textContent,/随身已满/);
 u.press('返回存取');u.digit('3');u.digit('ok');await u.ack();await u.ack();await u.open();
 assert.match(u.desk.textContent,/只能再放 3/);u.press('取息');assert.match(u.desk.textContent,/领取 3 盒币/);
 u.press('确认取息');await u.ack();assert.equal(x.state.coins,maxBalance);
 assert.equal(x.read().interest.whole,6);assert.ok(u.find('取息').disabled);
});

test('过期报价或残缺回执不能造成成功假象。回查仍需本人原号，核对不发新单',async t=>{
 const x=bank(t),u=await atm(x);await u.open();
 u.press('旧款起息');x.transfer('withdraw',12);u.press('确认起息');await u.ack();
 assert.equal(x.read().interest.earning,0);assert.match(u.desk.textContent,/已变/);
 u.press('刷新存单');await u.ack();u.press('旧款起息');u.press('确认起息');await u.ack();
 u.advance(day);u.press('刷新存单');await u.ack();u.press('取息');u.press('确认取息');
 const origin=x.act(u.last().body),before=u.published.length;
 const bad=structuredClone(origin);bad.receipt.wholeAfter++;await u.ack(bad);
 assert.equal(u.published.length,before);assert.ok(u.find('核对原单'));
 for(const mutate of [d=>d.receipt.requestId=randomUUID(),d=>d.receipt.owner='7210999',d=>d.receipt.remainder++,
  d=>d.interest.version--,d=>d.interest.nextAt++,d=>d.profile.bankCoins++,d=>d.replayed=false]){
  u.press('核对原单');assert.equal(u.last().body.action,'check');
  const response=x.act(u.last().body);mutate(response);await u.ack(response);
  assert.equal(u.published.length,before);assert.ok(!u.find('取息'));
 }
 u.press('核对原单');await u.ack();assert.equal(u.published.length,before+1);assert.ok(!u.find('核对原单'));
 assert.equal(u.calls.filter(r=>r.body?.action==='claim').length,1);
});

test('仅银行本人同步后显示。离场、换人和过期连接都丢弃迟到回复，旧 ATM 只能关窗',async t=>{
 const x=bank(t);
 for(const options of [{room:'4'},{room:'home'},{synced:false}]){
  const u=await atm(x,options);assert.ok(u.key.hidden);u.key.onclick();assert.equal(u.calls.length,1);
 }
 for(const leave of [
  u=>u.hostChange({account:'7210027'}),u=>u.hostChange({server:3}),
  u=>{u.root.BoxScenes.current='4';u.root.emit('box:scenechanged');},
  u=>{u.online.ready=false;u.root.emit('box:online-count');},
  u=>{u.frame.isConnected=false;u.win.emit('pagehide');}
 ]){
  const u=await atm(x);await u.open();u.press('旧款起息');u.press('确认起息');
  const pending=u.last();leave(u);assert.ok(pending.options.signal.aborted);
  await u.ack(x.read());assert.equal(u.published.length,1);assert.ok(u.key.hidden);assert.ok(u.desk.hidden);
  assert.equal(u.timers.size,0);u.digit('ok');assert.equal(u.last(),pending);
 }
});

test('余额更新撤销待确认页，原位置重按不提交。返回键保留未动过的输入，资料变化后清空',async t=>{
 const x=bank(t),u=await atm(x);u.digit('5');await u.open();
 u.press('旧款起息');const old=u.find('确认起息');
 const changed=x.transfer('withdraw',45);u.hostChange(changed.profile);
 assert.ok(!u.find('确认起息'));old.onclick();assert.equal(u.calls.length,2);
 assert.match(u.desk.textContent,/资料已更新/);
 u.press('刷新存单');await u.ack();u.press('旧款起息');u.win.emit('keydown',{key:'Escape'});
 u.win.emit('keydown',{key:'Escape'});assert.ok(u.desk.hidden);assert.equal(u.el('amount').textContent,'0');
 assert.equal(u.el('savings').textContent,'2455');assert.equal(x.read().interest.earning,0);
 assert.match(file('interest.css'),/\.bi-review \.bi-gold\{order:-1/);
});

test('开单后立即退出，原号留待核对。关窗后迟来的成功不得发布回执或改当前 ATM',async t=>{
 const cache=new Map(),x=bank(t,{bankCoins:0});x.transfer('deposit',1000);x.tick(day);
 const u=await atm(x,{cache});await u.open();u.press('取息');u.press('确认取息');
 const q=u.last(),completed=x.act(q.body),n=u.published.length;
 u.press('关闭 ATM');assert.equal(u.closes(),1);assert.ok(q.options.signal.aborted);await u.ack(completed);
 assert.equal(u.published.length,n);assert.ok(u.desk.hidden);assert.equal(u.desk.textContent,'');
 const b=await atm(x,{cache});await b.open();assert.equal(b.last().path,url);
 assert.ok(!b.find('确认取息'));b.press('核对原单');await b.ack();
 assert.equal(cache.size,0);assert.equal(x.state.coins,9001);
 assert.match(b.desk.textContent,/已核对原单/);
});
