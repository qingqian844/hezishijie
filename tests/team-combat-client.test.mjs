import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {combatFixture} from './team-combat-fixture.mjs';
const tick=()=>new Promise(r=>setImmediate(r)),settled=async()=>{for(let n=0;n<5;n++)await tick();};
function browser(x,account,{lazy=false}={}){let profile=x.profile(account),next=0,fault=null;const calls=[],adoptions=[],timers=new Map(),listeners=new Map(),descendants=n=>n.children.flatMap(c=>[c,...descendants(c)]),matches=(n,s)=>s.startsWith('#')?n.id===s.slice(1):s.startsWith('.')?n.className.split(/\s+/).includes(s.slice(1)):n.tagName===s;
 class Element{constructor(tag){this.tagName=tag;this.className='';this.id='';this.children=[];this.events={};this.attributes={};this.value='';this.disabled=false;this.parentNode=null;this._text='';}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}set textContent(v){this._text=String(v);this.replaceChildren();}append(...nodes){for(const n of nodes){n.parentNode=this;this.children.push(n);}}replaceChildren(...nodes){this.children=[];this.append(...nodes);}remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(n=>n!==this);this.parentNode=null;}setAttribute(k,v){this.attributes[k]=v;}addEventListener(k,f){(this.events[k]??=[]).push(f);}querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(p=>matches(n,p.trim())));}querySelector(s){return this.querySelectorAll(s)[0]||null;}matches(s){return s.split(',').some(p=>matches(this,p.trim()));}click(){if(!this.disabled)for(const f of this.events.click||[])f({stopPropagation(){}});}}
 const body=new Element('body'),stage=new Element('div');stage.id='mapContainer';body.append(stage);const document={body,hidden:false,activeElement:body,createElement:t=>new Element(t),querySelector:s=>body.querySelector(s)},emit=(k,detail)=>{for(const f of listeners.get(k)||[])f({detail});};
 const context={document,console,crypto:globalThis.crypto,setInterval(f){timers.set(++next,f);return next;},clearInterval(i){timers.delete(i);},addEventListener(k,f){listeners.set(k,[...(listeners.get(k)||[]),f]);},removeEventListener(k,f){listeners.set(k,(listeners.get(k)||[]).filter(v=>v!==f));},BoxTeams:{close(){},open(){return Promise.resolve(true);}}};
 context.BoxAPI={getProfile:()=>profile,adopt:p=>{profile=p;adoptions.push(p.account);emit('box:profile',p);},async request(url,options={}){calls.push({url,options:structuredClone(options)});const a=profile.account,ctx={sessionId:'session:'+a};let result;if(url==='/api/teams/combat')result=x.combat.getTeamCombat(a,ctx);else if(url==='/api/teams/combat/action')result=x.combat.teamCombatAction(a,JSON.parse(JSON.stringify(options.body)),ctx);else throw Error('Unexpected '+url);if(fault&&options.method==='POST'){const f=fault;fault=null;await f(result);}return structuredClone(result);}};
 context.window=context;vm.runInNewContext(readFileSync(new URL(lazy?'../public/legacy/local-teams.js':'../public/legacy/team-combat-assets/client.js',import.meta.url),'utf8'),context);return {api:context.BoxTeamCombat,context,calls,adoptions,timers,get:s=>body.querySelector(s),button:t=>body.querySelectorAll('button').find(b=>b.textContent===t),profile:()=>profile,switchAccount(a){profile=x.profile(a);emit('box:accountchanged');},lose(){fault=async()=>{throw Error('isolated combat reply lost');};},defer(){let done;const pending=new Promise(r=>done=r);fault=()=>pending;return done;}};
}
function setup(t){const x=combatFixture(t),a=x.user(),b=x.user('2222222');x.enroll(a);x.enroll(b);const one=x.create(a),two=x.create(b,'另一堂');x.residence(a,one);x.residence(b,two);x.advance(86400000);return {x,a,b,one,two};}
test('actual page equips a real relic and submits boss intent without damage or reward claims',async t=>{const {x,a}=setup(t);x.act(a,'setRelic',{kind:'staff'});x.setTime(Date.UTC(2026,9,20,11));const h=browser(x,a);await h.api.open();h.button('携带堂器').click();await settled();assert.equal(x.combat.getTeamCombatSnapshot(a).teamRelic.id,'staff');assert.ok(h.button('卸下堂器'));const before=h.api.state.boss.hp;h.button('攻击年兽').click();await settled();assert.ok(h.api.state.boss.hp<before);const body=h.calls.filter(c=>c.url.endsWith('/action')).at(-1).options.body;assert.equal(body.action,'bossHit');assert.equal('damage'in body,false);assert.equal('coins'in body,false);assert.match(h.get('.teams-status').textContent,/本次命中/);h.api.close();assert.equal(h.timers.size,0);});
test('two real owner UIs declare, explicitly accept, enrol and render committed server battle report',async t=>{const {x,a,b,two}=setup(t),first=browser(x,a),second=browser(x,b);
 const shown=[];for(const side of [first,second])side.context.BoxGame={openKuntaClub:view=>shown.push(view)};
 await first.api.open();await second.api.open();first.get('.teams-war-rival').value=String(two);first.button('向所选堂宣战').click();first.button('确定').click();await settled();await second.api.refresh();second.button('应战').click();await settled();await first.api.refresh();first.button('报名参战').click();await settled();await second.api.refresh();second.button('报名参战').click();await settled();await first.api.refresh();first.button('提前收兵结算').click();first.button('确定').click();await settled();assert.equal(first.api.state.war.status,'completed');assert.ok(first.get('.teams-combat-replay'));assert.ok(first.api.state.war.report.events.some(e=>e.type==='attack'));
 await second.api.refresh();
 for(const side of [first,second]){
  assert.equal(side.api.state.war.myContribution.points,1);
  assert.match(side.get('.club-war-entry').textContent,/个人贡献 \+1/);
  const old=side.button('昆塔手册 · 换药'),report=side.get('.teams-combat-replay');
  report.open=true;side.get('.teams-combat').scrollTop=80;
  await side.api.refresh();old.click();assert.deepEqual(shown,[]);
  assert.ok(side.get('.teams-combat-replay').open);
  assert.equal(side.get('.teams-combat').scrollTop,80);
 }
 const request=second.context.BoxAPI.request;
 for(const changed of ['capped','old','wrong-round']){
  second.context.BoxAPI.request=async(...args)=>{
   const result=await request(...args),war=result.combat.war;
   if(changed==='old')war.myContribution=null;
   else if(changed==='capped')war.myContribution.points=0;
   else war.myContribution.warId='earlier';
   return result;
  };
  await second.api.refresh();
  const notice=second.get('.club-war-entry').textContent;
  if(changed==='capped')assert.match(notice,/个人贡献 \+0（当日已满）/);
  else assert.doesNotMatch(notice,/个人贡献 \+/);
 }
 first.button('昆塔手册 · 换药').click();assert.deepEqual(shown,['contribution']);
 assert.equal(first.timers.size,0);
 first.api.close();second.api.close();});
test('unknown economic reply preserves exact nonce and retry confirms one actual truce debit',async t=>{const {x,a}=setup(t),h=browser(x,a);await h.api.open();h.lose();h.button('免战一天（5000盒币）').click();h.button('确定').click();await settled();assert.equal(x.profile(a).coins,95000);assert.match(h.get('.teams-status').textContent,/reply lost/);h.button('重试确认上次堂战操作').click();await settled();const calls=h.calls.filter(c=>c.url.endsWith('/action'));assert.deepEqual(calls[0].options.body,calls[1].options.body);assert.equal(x.profile(a).coins,95000);h.api.close();});
test('late old-account combat receipt cannot adopt its wallet or reopen panel after account change',async t=>{const {x,a,b}=setup(t),h=browser(x,a);await h.api.open();const release=h.defer();h.button('免战一天（5000盒币）').click();h.button('确定').click();await tick();h.switchAccount(b);const adopted=h.adoptions.length;release();await settled();assert.equal(h.api.visible,false);assert.equal(h.profile().account,b);assert.equal(h.adoptions.length,adopted);assert.equal(x.profile(a).coins,95000);assert.equal(x.profile(b).coins,100000);assert.equal(h.timers.size,0);});
test('standing rejection remains visible after authoritative refresh and makes no wallet or HP claim',async t=>{const {x,a}=setup(t);x.setTime(Date.UTC(2026,9,20,11));x.live.set(a,{moving:true});const h=browser(x,a);await h.api.open();const before=h.api.state.boss.hp;h.button('攻击年兽').click();await settled();assert.match(h.get('.teams-status').textContent,/站定/);assert.equal(h.get('.teams-status').attributes.role,'alert');assert.equal(h.api.state.boss.hp,before);assert.equal(x.profile(a).coins,100000);h.api.close();});
test('a delayed combat script load cannot open for a changed account or after the initiating hall panel closed',async t=>{const {x,a,b}=setup(t);for(const change of ['account','close']){const h=browser(x,a,{lazy:true});let opened=0;const p=h.context.BoxTeams.openCombat(),script=h.get('script');assert.equal(script.src,'/legacy/team-combat-assets/client.js?v=video-794');if(change==='account')h.switchAccount(b);else h.context.BoxTeams.close();h.context.BoxTeamCombat={open(){opened++;return true;}};for(const callback of script.events.load)callback();assert.equal(await p,false);assert.equal(opened,0);}});
