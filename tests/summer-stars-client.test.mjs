import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';

const source=readFileSync(new URL('../public/legacy/canvas/summer-stars/summer.js',import.meta.url),'utf8');
function page(scene='1'){
 const {document,Element,Events}=fixture.dom();
 Object.defineProperty(Element.prototype,'isConnected',{get(){return document.body.contains(this);}});
 const win=new Events(),host=new Events(),calls=[],messages=[],adopted=[];
 const base={account:'7111111',scene,server:20,revision:4};
 let current={...base,inventory:{caps:[]}};
 for(const id of ['stars','status','lit','today','amount','need','leave','track','actions','racing','planting','spirits','battle','item','itemName','rules']){
  const el=document.createElement(['leave','track'].includes(id)?'button':'div');el.id=id;document.body.append(el);
 }
 Object.assign(host,{BoxScenes:{current:scene},postMessage:m=>messages.push(m),
  BoxAPI:{getProfile:()=>current,adopt(p){adopted.push(p);current=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,document,parent:host,crypto:{randomUUID},AbortController,location:{origin:'https://local.test'},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,win);
 const el=id=>document.getElementById(id);
 const find=name=>document.body.querySelectorAll('button').find(e=>e.textContent===name);
 const press=name=>{const b=find(name);assert.ok(b&&!b.disabled,name);b.onclick();return b;};
 function result(n=30,claimed=false){
  const profile={...base,revision:claimed?5:4,inventory:{caps:claimed?[['10371','活跃星套装',0,'Infinity','summer-stars-v1']]:[]}};
  const receipt=claimed?{...calls.find(r=>r.options.body).options.body,hat:'10371',stars:30,at:1375462800000}:null;
  const summerStars={...base,revision:profile.revision,today:15919,history:Array.from({length:n},(_,i)=>15919-i),
    stars:n,goal:30,lit:n>0,goggles:n*3,ties:4,bottles:30,canes:16,prize:'10371',owned:claimed,listed:false,ready:n===30&&!claimed,
    receipt,...(n===30&&!claimed&&{ticket:'a'.repeat(32)})};
  return {profile,summerStars,...claimed&&{receipt:structuredClone(receipt),replayed:false}};
 }
 async function reply(data){
  const call=calls.at(-1);assert.equal(call.options.adoptProfile,false);
  if(!data)call.reject(Error('offline'));else call.resolve(data);
  await new Promise(resolve=>setImmediate(resolve));
 }
 return {win,host,calls,messages,adopted,el,find,press,reply,result};
}

test('活跃星 · 首日和满星页只从本人房间进入挑战，没满 30 天没有领取按钮',async()=>{
 for(const n of [0,1,29,30]){
  const {calls,reply,result,el,find,messages}=page();
  assert.equal(el('track').disabled,true);assert.equal(calls[0].url,'/api/summer-stars');
  await reply(result(n));
  assert.equal(el('stars').children.length,30);
  assert.equal(el('stars').children.filter(c=>c.className.includes('lit')).length,n);
  assert.equal(!!find('领取活跃星套装'),n===30);
  el('track').onclick();assert.equal(messages.length,1);assert.equal(messages[0].rule,'summerStars');
  assert.equal(messages[0].destination,'race');assert.equal(calls.length,1);
 }
});

test('活跃星 · 不接受重复日期、错误奖励、未持有的套装、伪造进度或者过期人物',async()=>{
 for(const change of [r=>r.history[1]=r.history[0],r=>r.today--,r=>r.prize='10372',r=>r.stars++,
  r=>r.goal=10,r=>r.goggles=-1,r=>r.canes=-16,r=>r.canes=15,r=>delete r.canes,r=>r.bottles=-1,r=>delete r.bottles,r=>r.ties=-1,r=>r.ties='2',r=>delete r.ties,r=>r.owned=true,r=>r.server=1,r=>r.ticket='stale',r=>r.revision--]){
  const {reply,result,el,adopted,find}=page();
  const data=result();change(data.summerStars);await reply(data);
  assert.ok(find('重新读取'));assert.equal(el('track').disabled,true);assert.equal(adopted.length,0);
 }
});

test('活跃星 · 二次确认、取消、重复点击、丢回包与错误回执，只以账本和本人背包为准',async()=>{
 for(const mode of ['ok','late','wrong','missing']){
  const {calls,reply,result,el,press,messages,adopted}=page();
  await reply(result());press('领取活跃星套装');press('再想想');assert.equal(calls.length,1);
  press('领取活跃星套装');const yes=press('确认领取');yes.onclick();el('track').onclick();
  assert.equal(calls.length,2);assert.equal(messages.length,0);
  assert.equal(calls[1].url,'/api/summer-stars/action');
  const data=result(30,true);
  if(mode==='wrong')data.receipt.requestId=randomUUID();
  if(mode==='missing')data.profile.inventory.caps=[];
  await reply(mode==='late'?null:data);
  if(mode!=='ok'){
   assert.equal(adopted.length,0);press('核对领奖记录');assert.equal(calls.length,3);
   assert.equal(calls[2].url,'/api/summer-stars');assert.equal(calls[2].options.body,undefined);
   await reply(result(30,true));
  }
  assert.equal(adopted.length,1);press('去试戴');assert.equal(messages[0].destination,'10371');
  assert.equal(calls.filter(c=>c.options.method==='POST').length,1);
 }
});

test('活跃星 · 领取中离场会停止读取，迟到的回执不能替换下一场景的装扮',async()=>{
 const {calls,reply,result,press,adopted,host,messages}=page();
 await reply(result());press('领取活跃星套装');press('确认领取');
 host.BoxScenes.current='4';host.emit('box:scenechanged');
 assert.equal(calls[1].options.signal.aborted,true);await reply(result(30,true));
 assert.equal(adopted.length,0);assert.equal(messages.length,1);assert.equal(messages[0].type,'box-world-close-game');
});

test('种植达人 · 农场默认看到头绳，切页不发奖，刷新、确认、换场都沿用原星星册',async()=>{
 for(const scene of ['farm','garage','1']){
  const {calls,reply,result,el,press,messages,host}=page(scene);
  el('planting').onclick();assert.equal(calls.length,1);
  await reply(result(1));assert.equal(el('itemName').textContent,scene==='farm'?'嘎嘎的头绳':'菠菜的防风镜');
  el('planting').onclick();assert.equal(el('amount').textContent,'头绳 × 4');
  assert.match(el('rules').textContent,/每株得 2 根/);
  el('racing').onclick();assert.equal(el('amount').textContent,'防风镜 × 3');assert.equal(calls.length,1);
  el('planting').onclick();press('刷新记录');el('racing').onclick();
  const next=result(30);next.summerStars.ties=6;await reply(next);
  assert.equal(el('amount').textContent,'头绳 × 6');press('领取活跃星套装');
  assert.equal(el('racing').disabled,true);el('racing').onclick();el('track').onclick();assert.equal(messages.length,0);
  press('再想想');if(scene==='garage')host.BoxScenes.current='farm';
  el('track').onclick();assert.equal(messages.length,scene==='garage'?0:1);
  if(messages.length)assert.equal(messages[0].destination,'garden');
  assert.equal(calls.length,2);assert.ok(calls.every(c=>!c.options.body));
 }
});

test('精灵达人 · 只读本人的奶瓶余额，院子默认显示精灵达人，去仙境不自行修炼',async()=>{
 for(const scene of ['home','1','farm']){
  const {calls,reply,result,el,messages}=page(scene);
  await reply(result(1));
  assert.equal(el('spirits').getAttribute('aria-pressed'),String(scene==='home'));
  el('spirits').onclick();assert.equal(el('amount').textContent,'奶瓶 × 30');
  assert.match(el('rules').textContent,/普通仙境得 30 个，密使得 60 个/);
  assert.equal(el('track').textContent,'去吉祥仙境 ›');el('track').onclick();
  assert.equal(messages[0].rule,'summerStars');assert.equal(messages[0].destination,'paradise');
  assert.equal(calls.length,1);
 }
});

test('战斗达人 · 从星星册前往扭蛋机只读本人手杖，不自动扭蛋或开战',async()=>{
 const {reply,result,el,messages,calls}=page('boxSchool');
 await reply(result(1));el('battle').onclick();
 assert.equal(el('amount').textContent,'手杖 × 16');
 assert.equal(el('item').src,'canes.svg');assert.equal(el('itemName').textContent,'长老的钻石手杖');
 el('track').onclick();
 assert.equal(messages.length,1);assert.equal(messages[0].destination,'machine');assert.equal(calls.length,1);
});

test('活跃星 · 打开达人的宝藏保留页签，不同时领取或前往比赛',async()=>{
 for(const [mode,item] of [['racing','goggles'],['spirits','bottles'],['planting','ties'],['battle','canes']]){
  const x=page();await x.reply(x.result(30));x.el(mode).onclick();x.press('达人的宝藏');
  assert.equal(x.messages.length,1);assert.equal(x.messages[0].destination,item);assert.equal(x.calls.length,1);
 }
});
