import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {marchFixture,LIMIT} from './helpers/team-march.mjs';

const source=file=>readFileSync(new URL('../public/legacy/team-combat-assets/'+file,import.meta.url),'utf8');
const flush=()=>new Promise(ok=>setImmediate(ok));
function browser(f,who){
 const descendants=node=>node.children.flatMap(k=>[k,...descendants(k)]);
 const matches=(n,s)=>s[0]==='#'?n.id===s.slice(1):s[0]==='.'?n.className.split(/\s+/).includes(s.slice(1)):n.tagName===s;
 class Element{
  constructor(tag){this.tagName=tag;this.children=[];this.id='';this.className='';this.text='';this.events={};this.attributes={};}
  set textContent(s){this.text=String(s);this.children=[];}
  get textContent(){return this.text+this.children.map(child=>child.textContent).join('');}
  append(...nodes){for(const node of nodes){node.parent=this;this.children.push(node);}}
  replaceChildren(...nodes){this.children=[];this.append(...nodes);}
  setAttribute(k,v){this.attributes[k]=v;}
  addEventListener(kind,fn){(this.events[kind]??=[]).push(fn);}
  querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(k=>matches(n,k.trim())));}
  querySelector(s){return this.querySelectorAll(s)[0]||null;}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);}
  click(){if(!this.disabled)for(const fn of this.events.click||[])fn({stopPropagation(){}});}
 }
 const body=new Element('body'),taps=[],timers=new Set();
 let profile=f.x.profile(who),alter=null;
 const context={console,crypto:globalThis.crypto,setInterval(cb){timers.add(cb);return cb;},clearInterval(cb){timers.delete(cb);},
  document:{body,activeElement:body,createElement:t=>new Element(t),querySelector:s=>body.querySelector(s)},
  BoxTeams:{close(){}},addEventListener(){},removeEventListener(){},
  BoxAPI:{getProfile:()=>profile,adopt:p=>{profile=p;},async request(path,input={}){
   if(path==='/api/teams/combat')return f.game.getTeamCombat(who);
   assert.equal(path,'/api/teams/combat/action');
   const q=structuredClone(input.body);taps.push(q);
   const answer=f.send(who,q);
   if(alter){const callback=alter;alter=null;callback(answer);}
   return answer;
  }}};
 context.window=context;
 for(const file of ['march.js','client.js'])vm.runInNewContext(source(file),context);
 const api=context.BoxTeamCombat,picker=s=>body.querySelector(s);
 const click=async s=>{const n=picker(s);assert.ok(n,s);assert.ok(!n.disabled,s);n.click();await flush();};
 const modal=async accept=>{
   const overlay=picker('.teams-overlay');assert.ok(overlay);
   const ctrls=overlay.querySelectorAll('button');
   assert.equal(ctrls[accept?0:1].textContent,accept?'确定':'取消');
   ctrls[accept?0:1].click();await flush();
 };
 const open=async()=>{assert.ok(await api.open());await click('.teams-march-open');assert.ok(picker('.march-board'),body.textContent);};
 return {api,view:context.BoxTeamMarch,open,picker,click,modal,body,taps,timers,alter:fn=>{alter=fn;}};
}
test('三月军册 · 真实两堂分别报名与确认，收兵后看逐回合战报并直接再开',async t=>{
 const f=marchFixture(t),a=browser(f,f.a),b=browser(f,f.b);
 await a.open();await b.open();
 await a.click('#march-rules');assert.match(a.body.textContent,/最多 24 枚/);await a.click('#march-home');
 await a.click('#march-launch');await a.modal(false);assert.equal(a.taps.length,0);
 await a.click('#march-launch');await a.modal(true);assert.ok(a.picker('#march-ready').disabled);
 const id=a.api.state.war.id;assert.equal(a.taps[0].action,'launchMarch');
 await a.click('#march-join');await b.api.refresh();await b.click('#march-join');
 assert.equal(b.api.state.war.rosters[0].length,1);await b.click('#march-ready');await b.modal(true);
 await a.api.refresh();await a.click('#march-ready');await a.modal(true);
 assert.equal(a.api.state.war.status,'completed');assert.match(a.body.textContent,/本人本场贡献\+1/);
 await a.click('#march-log');assert.ok(a.picker('.march-event'));await a.click('#march-home');
 await b.api.refresh();assert.match(b.body.textContent,/堂金币/);
 await a.click('#march-launch');await a.modal(true);
 assert.notEqual(a.api.state.war.id,id);assert.equal(a.api.state.march.declared,2);
 assert.equal(a.api.state.horns,22);assert.equal(f.count('team_combat_war_settlements'),1);
 a.api.close();b.api.close();assert.equal(a.timers.size+b.timers.size,0);
});

test('三月军册 · 免战少钱和非堂主禁用，复核取消不扣款，错误回信按原单重试',async t=>{
 const f=marchFixture(t),a=browser(f,f.a),c=browser(f,f.c);
 await a.open();await c.open();
 assert.ok(c.picker('#march-launch').disabled);await c.click('#march-shield');
 assert.ok(c.picker('#march-pay').disabled);assert.match(c.body.textContent,/仅堂主操作/);
 await a.click('#march-shield');assert.ok(a.picker('#march-pay').disabled);
 f.exchange(f.a,70);await a.api.refresh();const old=a.picker('#march-pay');
 await a.api.refresh();old.click();assert.equal(a.picker('.teams-overlay'),null);
 await a.click('#march-pay');assert.match(a.picker('.teams-overlay').textContent,/70 变为 20/);
 await a.modal(false);assert.equal(f.wallet(f.a).balance,70);
 a.alter(r=>{r.operation.effect.balanceAfter++;});
 await a.click('#march-pay');await a.modal(true);
 assert.ok(a.picker('#march-retry'));assert.equal(f.wallet(f.a).balance,20);
 await a.click('#march-retry');assert.deepEqual(a.taps[0],a.taps[1]);
 assert.match(a.body.textContent,/已核实/);assert.ok(a.picker('#march-pay').disabled);
 assert.equal(f.count('box_crystal_shop_receipts'),1);assert.equal(f.wallet(f.a).balance,20);
 a.api.close();c.api.close();
});

test('三月军册 · 丢失吹号回执、关窗重连、单边截止无胜负，重来不会再扣原号角',async t=>{
 const f=marchFixture(t),a=browser(f,f.a);await a.open();
 a.alter(()=>{throw Error('已发出，尚未收到回执');});
 await a.click('#march-launch');await a.modal(true);
 assert.ok(a.picker('#march-retry'));await a.click('#march-retry');
 assert.deepEqual(a.taps[0],a.taps[1]);assert.equal(f.read(f.a).horns,23);
 await a.click('#march-join');const war=a.api.state.war.id;a.api.close();
 await a.open();assert.equal(a.api.state.war.id,war);assert.match(a.body.textContent,/撤回报名/);
 f.x.advance(LIMIT);await a.api.refresh();
 assert.match(a.body.textContent,/未交手/);assert.match(a.body.textContent,/没有胜负/);
 assert.equal(a.api.state.war.outcome.gold,0);a.api.close();
});

test('三月军册 · 原战书可返回，旧报名不会在连战军册重报，按钮过期不发令',async t=>{
 const f=marchFixture(t),a=browser(f,f.a);
 const old=f.play(f.a,'declare',{rivalTeamId:f.blue}).operation.effect.warId;
 await a.open();assert.match(a.body.textContent,/旧战书正在进行/);
 assert.equal(a.picker('#march-launch'),null);assert.equal(a.picker('#march-pay'),null);
 await a.click('#march-old');assert.equal(a.api.state.war.id,old);assert.ok(a.picker('.teams-combat'));
 f.play(f.b,'accept',{warId:old});f.enter(f.a,old);
 await a.api.refresh();assert.match(a.body.textContent,/取消本人报名/);
 await a.click('.teams-march-open');assert.match(a.body.textContent,/之前报名的成员/);
 const stale=a.picker('#march-reload');a.api.close();stale.click();await flush();assert.equal(a.taps.length,0);
});

test('三月军册 · 逐项校验号角、期限、阵营、参战名单与单场转账上限',t=>{
 const f=marchFixture(t),h=browser(f,f.a),who=f.a,{sound}=h.view;
 const id=f.start();f.enter(f.a,id);f.enter(f.b,id);
 const valid=(c)=>sound(c,who,f.x.now());
 function rejects(edits){
  const c=f.read(who);assert.ok(valid(c));
  for(const edit of edits){const q=structuredClone(c);edit(q);assert.equal(valid(q),false,String(edit));}
 }
 rejects([c=>c.horns=25,c=>c.war.signupUntil++,c=>c.war.attacker=9999,c=>c.war.rosters[1]=c.war.rosters[0],
   c=>c.march.wallet.balance=-1,c=>c.war.ready=[true,true],c=>c.war.acceptUntil=c.war.declaredAt,
   c=>c.march.rules.truceCrystals=1,c=>c.march.rules.stakeMax=400,c=>c.rivals[0].losses=-1]);
 f.ready(f.a,id);f.ready(f.b,id);
 rejects([c=>c.war.endedAt=c.war.signupUntil+1,c=>c.war.outcome.gold=40001,
   c=>c.war.outcome.winner=null,c=>c.war.report.events[0].account='unknown',c=>c.war.outcome.receiptId='wrong']);
});

test('三月军册 · 正常倒计时保留原按钮，名单变更清掉过期的确认提示',async t=>{
 const f=marchFixture(t),a=browser(f,f.a);await a.open();
 const id=f.start();f.enter(f.a,id);f.enter(f.b,id);await a.api.refresh();
 const current=a.picker('#march-ready');
 f.x.advance(5000);await a.api.refresh(true);
 assert.equal(a.picker('#march-ready'),current);assert.equal(a.picker('#march-clock').textContent,'余 19 分 55 秒');
 await a.click('#march-ready');await a.modal(true);
 assert.match(a.body.textContent,/本堂已确认/);
 f.enter(f.c,id);await a.api.refresh(true);
 assert.notEqual(a.picker('#march-ready'),current);assert.equal(a.picker('#march-ready').disabled,false);
 assert.doesNotMatch(a.body.textContent,/本堂已确认/);
 a.api.close();
});

test('三月军册 · 第三堂当天不能选战，过零点可切换目标，确认后只登记所选堂',async t=>{
 const f=marchFixture(t),a=browser(f,f.a),other=f.x.user('5555555');
 f.x.enroll(other);
 const id=f.x.create(other,'第三座堂');
 f.x.residence(other,id);
 await a.open();await a.click('#march-next');
 assert.match(a.body.textContent,/第三座堂/);assert.equal(a.picker('#march-launch').disabled,true);
 f.x.advance(86400000);await a.api.refresh(true);
 assert.match(a.body.textContent,/第三座堂/);assert.equal(a.picker('#march-launch').disabled,false);
 await a.click('#march-prev');assert.match(a.body.textContent,/远山/);
 await a.click('#march-next');await a.click('#march-launch');await a.modal(true);
 assert.equal(f.read(f.a).war.defender,id);assert.equal(f.read(other).war.attacker,f.red);
 assert.equal(f.read(f.b).war,null);a.api.close();
});
