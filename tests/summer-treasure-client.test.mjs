import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import fixture from './helpers/tower-client-fixture.cjs';
import {league} from './helpers/summer-gold.mjs';

const source=readFileSync(new URL('../public/legacy/canvas/summer-stars/treasure.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../public/legacy/canvas/summer-stars/treasure.html',import.meta.url),'utf8');
function page(x,hash='#ties'){
 const {document,Events}=fixture.dom();
 const win=new Events(),host=new Events(),calls=[],messages=[],adopted=[];
 let profile=x.p.profile();
 for(const [,tag,id] of html.matchAll(/<(\w+) [^>]*?\bid="(\w+)"/g)){
  const node=document.createElement(tag);node.id=id;document.body.append(node);
 }
 Object.assign(host,{BoxScenes:{current:profile.scene},postMessage:v=>messages.push(v),
  BoxAPI:{getProfile:()=>profile,adopt:p=>{adopted.push(p);profile=p;host.emit('box:profile');}}});
 Object.assign(win,{window:win,parent:host,document,crypto:{randomUUID},AbortController,location:{origin:'https://local.test',hash},
  BoxAPI:{request:(url,options)=>new Promise((resolve,reject)=>calls.push({url,options,resolve,reject}))}});
 runInNewContext(source,win);
 const el=id=>document.getElementById(id);
 const button=name=>el('actions').children.find(e=>e.textContent===name);
 const press=name=>{const b=button(name)||el(name);assert.ok(b&&!b.disabled,name);b.onclick();return b;};
 async function reply(result){
  const item=calls.at(-1);assert.ok(item);
  assert.equal(item.options.adoptProfile,false);
  if(!result)item.reject(Error('lost response'));else item.resolve(result);
  await new Promise(resolve=>setImmediate(resolve));
 }
 const last=()=>calls.at(-1).options.body;
 return {host,calls,adopted,messages,el,press,button,reply,last};
}

test('达人宝藏页 · 今日昨日和活动页签只读，同一笔断线重读后只打开原奖蛋',async t=>{
 const g=league(t),x=g.contestant();
 x.harvest();g.midnight();
 const {el,calls,adopted,press,reply,messages,last}=page(x);
 assert.equal(calls[0].url,'/api/summer-treasure');
 await reply(x.get());
 assert.equal(el('trend').textContent,'头绳榜');assert.equal(el('claim').textContent,'看昨日奖');
 press('goggles');press('bottles');press('canes');press('ties');
 assert.equal(el('claim').textContent,'领金钥匙');assert.equal(el('ranks').children.length,1);
 press('claim');press('再想想');assert.equal(calls.length,1);
 press('claim');const btn=press('确认领钥匙');btn.onclick();
 assert.equal(calls.length,2);assert.equal(calls[1].url,'/api/summer-treasure/action');
 const cmd=last();assert.equal(cmd.action,'claimKey');assert.equal(cmd.kind,'ties');
 x.act(cmd);await reply(null);assert.equal(el('claim').disabled,true);
 press('核对原单');assert.deepEqual(last(),cmd);await reply(x.act(last()));
 assert.equal(el('balance').textContent,'× 1');assert.match(el('hint').textContent,/已核对原单/);
 press('open');press('再想想');assert.equal(calls.length,3);
 press('open');press('确认开箱');
 const open=last(),record=x.act(open).receipt;
 assert.equal(open.expectedBalance,1);assert.equal(open.expectedSpent,0);
 await reply(null);press('核对原单');assert.deepEqual(last(),open);await reply(x.act(last()));
 assert.equal(el('balance').textContent,'× 0');assert.equal(el('gift').hidden,false);
 assert.ok(el('gift').src.endsWith('/'+record.id+'.svg'));assert.equal(adopted.length,1);
 assert.equal(el('open').disabled,true);assert.equal(el('nursery').textContent,'去孵化箱');
 press('nursery');assert.equal(messages.length,1);assert.equal(messages[0].rule,'summerTreasure');
 assert.equal(messages[0].destination,'goldEgg');assert.equal(messages[0].eggId,record.eggId);
 assert.equal(calls.length,5);assert.equal(x.eggs().length,1);
});

test('达人宝藏页 · 前十表、本人、金钥匙与开箱收据不符时不渲染成功、不采纳档案',async t=>{
 const g=league(t),x=g.contestant();
 x.harvest();g.midnight();x.act(x.key());
 for(const change of [
  v=>v.scores.ties.yesterday.mine.place=2,v=>v.scores.ties.yesterday.rows[0].place=2,
  v=>v.scores.ties.yesterday.rows[0].name=null,v=>v.scores.ties.receipt.day--,
  v=>v.scores.ties.receipt.after++,v=>v.scores.ties.ready=true,
  v=>v.earned++,v=>v.spent++,v=>v.ready=false,v=>v.needsStarter=true,v=>v.account='other'
 ]){
  const e=page(x),bad=x.get();change(bad.summerTreasure);await e.reply(bad);
  assert.ok(e.button('重新读取'));assert.equal(e.el('open').disabled,true);assert.equal(e.adopted.length,0);
 }
 const before=x.get(),good=x.act(x.chest());
 for(const change of [r=>r.receipt.id='other',r=>r.receipt.eggId=randomUUID(),r=>r.receipt.after++,
   r=>r.summerTreasure.waiting=null,r=>r.summerTreasure.last.serial++,r=>r.summerTreasure.last.id='seedBaby',r=>r.profile.revision--]){
  const e=page({...x,p:{profile:()=>before.profile}});await e.reply(before);e.press('open');e.press('确认开箱');
  const bad=structuredClone(good);
  bad.summerTreasure.last.requestId=bad.receipt.requestId=e.last().requestId;
  change(bad);await e.reply(bad);
  assert.ok(e.button('核对原单'));assert.equal(e.el('gift').hidden,true);assert.equal(e.adopted.length,0);
 }
});

test('达人宝藏页 · 切换场景中断开箱回包，迟到的奖品不覆盖下一场景',async t=>{
 const g=league(t),x=g.contestant();
 x.harvest();g.midnight();x.act(x.key());
 const e=page(x);await e.reply(x.get());e.press('open');e.press('确认开箱');
 const result=x.act(e.last());e.host.BoxScenes.current='1';e.host.emit('box:scenechanged');
 assert.equal(e.calls.at(-1).options.signal.aborted,true);
 await e.reply(result);assert.equal(e.adopted.length,0);
 assert.equal(e.messages.at(-1).type,'box-world-close-game');assert.equal(x.view().balance,0);assert.equal(x.eggs().length,1);
});
