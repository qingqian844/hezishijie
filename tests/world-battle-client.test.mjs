import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {createWorldBattleStore} from '../server/world-battle-store.mjs';
const source=readFileSync(new URL('../public/legacy/local-world-battles.js',import.meta.url),'utf8'),copy=x=>JSON.parse(JSON.stringify(x)),settle=async()=>{await new Promise(r=>setImmediate(r));await new Promise(r=>setImmediate(r));};
function fixture(t,{scene='ditch'}={}){
 let time=2000000000000,ctx={account:'1000001',server:1,scene},profile,tid=0;const requests=[],adoptions=[],travels=[],timers=new Map(),listeners=new Map(),db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL) STRICT;');
 const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile),persist=p=>{p.revision++;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);},store=createWorldBattleStore({db,one,run,now:()=>time,requireProfile,persist,getPresence:a=>{const p=requireProfile(a);return {online:true,authenticated:true,server:p.server,scene:p.scene};},transaction:fn=>{db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}});
 for(const account of ['1000001','1000002']){const p={account,name:'界面盒子',server:1,scene:'stonehenge',coins:3000,bankCoins:0,revision:0,inventory:{items:[],caps:[],transports:[],gems:[],spirits:[],furniture:[],photos:[]},outfit:{hat:'default'}};run('INSERT INTO users VALUES(?,?)',account,JSON.stringify(p));store.worldBattleAction(account,{action:'camp-choose',camp:'konglong',requestId:randomUUID()});const saved=requireProfile(account);saved.scene=scene;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(saved),account);}profile=requireProfile(ctx.account);
 const descendants=n=>n.children.flatMap(c=>[c,...descendants(c)]);
 function matches(n,s){const tail=s.trim().split(/\s+/).at(-1),id=tail.match(/#([\w-]+)/),classes=[...tail.matchAll(/\.([\w-]+)/g)].map(x=>x[1]),tag=tail.match(/^[\w-]+/)?.[0],attrs=[...tail.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]+)["']?)?\]/g)];return (!id||n.id===id[1])&&(!tag||n.tagName===tag.toUpperCase())&&classes.every(c=>n.classList.contains(c))&&attrs.every(a=>n.getAttribute(a[1])!==null&&(a[2]===undefined||n.getAttribute(a[1])===a[2]));}
 class Element{
  constructor(tag){this.tagName=tag.toUpperCase();this.children=[];this.parentNode=null;this.dataset={};this.attrs={};this.style={setProperty(k,v){this[k]=v;}};this.listeners=new Map();this._classes=new Set();this._text='';this.disabled=false;this.classList={add:(...v)=>v.forEach(x=>this._classes.add(x)),remove:(...v)=>v.forEach(x=>this._classes.delete(x)),contains:x=>this._classes.has(x),toggle:(x,on)=>{const yes=on===undefined?!this._classes.has(x):on;if(yes)this._classes.add(x);else this._classes.delete(x);return yes;}};}
  set className(v){this._classes=new Set(v.split(/\s+/).filter(Boolean));}get className(){return [...this._classes].join(' ');}set id(v){this.attrs.id=v;}get id(){return this.attrs.id||'';}get isConnected(){return this===body||!!this.parentNode?.isConnected;}set textContent(v){this._text=String(v);this.replaceChildren();}get textContent(){return this._text+this.children.map(c=>c.textContent).join('');}
  append(...nodes){for(const n of nodes){n.remove();n.parentNode=this;this.children.push(n);}}prepend(...nodes){for(const n of nodes.reverse()){n.remove();n.parentNode=this;this.children.unshift(n);}}replaceChildren(...nodes){for(const n of this.children)n.parentNode=null;this.children=[];this.append(...nodes);}remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null;}
  setAttribute(k,v){if(k.startsWith('data-'))this.dataset[k.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]=String(v);else this.attrs[k]=String(v);}getAttribute(k){if(k.startsWith('data-'))return this.dataset[k.slice(5).replace(/-([a-z])/g,(_,v)=>v.toUpperCase())]??null;return this.attrs[k]??null;}
  addEventListener(k,fn){if(!this.listeners.has(k))this.listeners.set(k,[]);this.listeners.get(k).push(fn);}click(){if(!this.disabled)for(const fn of this.listeners.get('click')||[])fn({target:this,preventDefault(){},stopPropagation(){}});}focus(){document.activeElement=this;}querySelectorAll(s){return descendants(this).filter(n=>s.split(',').some(s=>matches(n,s)));}querySelector(s){return this.querySelectorAll(s)[0]||null;}closest(s){let el=this;while(el){if(matches(el,s))return el;el=el.parentNode;}return null;}
 }
 const body=new Element('body'),map=new Element('div'),mine=new Element('div');map.id='mapContainer';mine.id='move';mine.className='sprite';mine.style.left='512px';mine.style.top='400px';body.append(map);map.append(mine);
 const document={visibilityState:'visible',activeElement:body,createElement:t=>new Element(t),getElementById:id=>body.querySelector('#'+id),querySelectorAll:s=>body.querySelectorAll(s),addEventListener(k,fn){listeners.set('document:'+k,fn);}};
 class Clock extends Date{static now(){return time;}}
 const window={document,crypto:{randomUUID},Date:Clock,console,BoxAPI:{getProfile:()=>copy(profile),adopt:p=>{adoptions.push(copy(p));profile=copy(p);}},addEventListener(k,fn){listeners.set(k,fn);},setInterval(fn,ms){const id=++tid;timers.set(id,{fn,ms});return id;},clearInterval:id=>timers.delete(id),setTimeout(fn,ms){const id=++tid;timers.set(id,{fn,ms});return id;},clearTimeout:id=>timers.delete(id)};window.window=window;
 const request=(path,options)=>new Promise((resolve,reject)=>requests.push({path,options,account:ctx.account,resolve,reject,done:false}));vm.runInNewContext(source,window,{filename:'local-world-battles.js'});window.LocalWorldBattles.configure({getContext:()=>copy(ctx),request,applyProfile:window.BoxAPI.adopt,travel:(to,data)=>travels.push({to,data})});
 t.after(()=>{window.LocalWorldBattles.destroy();db.close();});
 return {key:e=>listeners.get('document:keydown')(e),window,api:window.LocalWorldBattles,requests,adoptions,travels,body,store,db,get profile(){return profile;},get context(){return ctx;},get:s=>body.querySelector(s),getAll:s=>body.querySelectorAll(s),pending:method=>requests.find(r=>!r.done&&(!method||(r.options.method||'GET')===method)),execute:r=>r.options.method==='POST'?store.worldBattleAction(r.account,r.options.body):store.getWorldBattles(r.account),async reply(r,data){r.done=true;r.resolve(data||this.execute(r));await settle();},async reject(r){r.done=true;r.reject(new Error('网络回执丢失'));await settle();},change(patch){ctx={...ctx,...patch};window.LocalWorldBattles.sceneChanged();},advance:ms=>time+=ms,requireProfile};
}
test('client reads current scope without starting a battle or creating a pretend opponent',async t=>{const x=fixture(t);assert.equal(x.requests.length,1);await x.reply(x.pending());assert.equal(x.requests.filter(r=>r.options.method==='POST').length,0);assert.ok(x.get('#wbHud'));assert.equal(x.get('.wbBoss'),null);assert.equal(x.get('.lwb-summon').textContent,'召集巨蚊兽');assert.ok(x.get('.wbSlot.s-fire').disabled);});
test('lost committed purchase reply retries the exact nonce and never spends browser inventory',async t=>{const x=fixture(t);await x.reply(x.pending());x.get('.lwb-supply-fire').click();const first=x.pending('POST'),nonce=first.options.body.requestId;assert.equal(x.profile.coins,3000);x.execute(first);await x.reject(first);assert.equal(x.requireProfile('1000001').coins,2990);assert.equal(x.profile.coins,3000);x.get('.lwb-retry').click();const retry=x.pending('POST');assert.equal(retry.options.body.requestId,nonce);await x.reply(retry);assert.equal(x.profile.coins,2990);assert.equal(x.profile.inventory.items.find(r=>r[1]==='fireball')[3],10);assert.equal(x.requests.filter(r=>r.options.method==='POST').length,2);});
test('late GET and POST replies cannot adopt an old account or resurrect a departed layer',async t=>{
 for(const phase of ['GET','POST']){const x=fixture(t);let request=x.pending();if(phase==='POST'){await x.reply(request);x.get('.lwb-supply-fire').click();request=x.pending('POST');}const result=x.execute(request),before=x.adoptions.length;x.change({account:'1000002',scene:'coffee2'});await x.reply(request,result);assert.equal(x.adoptions.length,before);assert.equal(x.get('#localWorldBattles'),null);}
});
test('only a fresh server boom event can request the volcano handoff',async t=>{
 const x=fixture(t,{scene:'boomzone'}),r=x.pending(),result=x.execute(r);result.profile.scene='volcano';result.worldBattles.scope.scene='volcano';await x.reply(r,result);assert.equal(x.travels.length,0);assert.equal(x.adoptions.length,0);x.api.refresh();const next=x.pending(),fresh=x.execute(next);fresh.profile.scene='volcano';fresh.worldBattles.scope.scene='volcano';fresh.worldBattles.saolei.events.push({id:randomUUID(),kind:'boom',account:'1000001',to:'volcano',at:fresh.worldBattles.now});await x.reply(next,fresh);assert.equal(x.travels.length,1);assert.equal(x.travels[0].to,'volcano');
});
test('source wall clipping stops at the first boundary and permits escape from an old wall position',async t=>{const x=fixture(t,{scene:'boomzone'});await x.reply(x.pending());const a=x.api.clipWalk('boomzone',{x:500,y:400},{x:500,y:600});assert.ok(a.y<480-1.40625&&a.y>476);const b=x.api.clipWalk('boomzone',{x:500,y:100},{x:500,y:400});assert.deepEqual(copy(b),{x:500,y:400});assert.deepEqual(copy(x.api.clipWalk('ditch',{x:1,y:2},{x:3,y:4})),{x:3,y:4});});

const toThree=x=>x.advance(Date.parse('2033-06-01T15:15:00+08:00')-2000000000000);
test('episode 3 baskets show a server receipt once, not a second inventory and no unsolicited fighting panel',async t=>{
 const x=fixture(t,{scene:'beach'});toThree(x);await x.reply(x.pending());
 assert.equal(x.getAll('.lwb-basket').length,2);assert.equal(x.get('#wbHud'),null);assert.equal(x.get('.lwb-rule-badge'),null);
 const first=x.get('.lwb-icebomb'),second=x.get('.lwb-fireball');
 first.click();second.click();
 assert.equal(x.requests.filter(r=>r.options.method==='POST').length,1);
 assert.equal(first.disabled,true);assert.equal(x.profile.inventory.items.length,0);
 const get=x.pending('POST');await x.reply(get);
 assert.match(x.get('.lwb-slip').textContent,/获得冰弹200个，已放入背包中/);
 assert.equal(x.profile.inventory.items[0][3],200);assert.equal(x.profile.coins,3000);
 assert.ok(x.get('.lwb-icebomb').title.includes('今日已领'));
 assert.equal(second.disabled,true);
 second.click();assert.equal(x.pending('POST'),undefined);
 x.get('.lwb-ok').click();assert.equal(x.get('.lwb-slip'),null);
 second.click();await x.reply(x.pending('POST'));
 assert.match(x.get('.lwb-slip').textContent,/获得火球200枚/);
 assert.deepEqual(x.profile.inventory.items.map(r=>r[3]),[200,200]);
});
test('uncertain or malformed basket replies retry the exact nonce, and stale responses cannot open a receipt',async t=>{
 for(const issue of ['lost','quantity','room','old']){
  const x=fixture(t,{scene:'beach'});toThree(x);await x.reply(x.pending());
  x.get('.lwb-icebomb').click();const req=x.pending('POST'),result=x.execute(req);
  if(issue==='lost')await x.reject(req);
  else{
    if(issue==='quantity')result.receipt.quantity=20;
    if(issue==='room')result.receipt.scene='8';
    if(issue==='old')x.change({scene:'1'});
    await x.reply(req,result);
  }
  assert.equal(x.get('.lwb-slip'),null);
  assert.equal(x.profile.inventory.items.length,0);
  if(issue==='old')continue;
  assert.equal(x.get('.lwb-fireball').disabled,true);
  x.get('.lwb-fireball').click();assert.equal(x.pending('POST'),undefined);
  x.get('.lwb-retry').click();const next=x.pending('POST');
  assert.deepEqual(next.options.body,req.options.body);await x.reply(next);
  assert.match(x.get('.lwb-slip').textContent,/已核对上次领取/);
  assert.equal(x.profile.inventory.items[0][3],200);
 }
});
test('a failed basket request shows the actual reason and leaves the other basket usable',async t=>{
 const x=fixture(t,{scene:'beach'});toThree(x);await x.reply(x.pending());
 x.get('.lwb-fireball').click();const req=x.pending('POST');req.done=true;
 req.reject(Object.assign(Error('今天已经领过火球了'),{status:409}));await settle();
 assert.match(x.get('.lwb-slip').textContent,/今天已经领过火球了/);
 assert.equal(x.profile.inventory.items.length,0);
 x.get('.lwb-ok').click();assert.equal(x.get('.lwb-icebomb').disabled,false);
});
test('single tokens disappear after a confirmed receipt, not on click; scene exit removes all icons',async t=>{
 const x=fixture(t,{scene:'tribe'});toThree(x);
 for(let i=0;i<15;i++){
  await x.reply(x.pending());if(x.get('.lwb-loose'))break;
  x.advance(600000);void x.api.refresh();
 }
 const n=x.getAll('.lwb-loose').length;assert.ok(n>0);
 x.get('.lwb-loose').click();assert.equal(x.getAll('.lwb-loose').length,n);
 await x.reply(x.pending('POST'));assert.equal(x.getAll('.lwb-loose').length,n-1);
 assert.match(x.get('.lwb-notice').textContent,/获得火球一枚/);
 assert.equal(x.profile.inventory.items[0][3],1);x.change({scene:'coffee'});
 assert.equal(x.get('.lwb-loose'),null);assert.equal(x.get('.lwb-fly'),null);
});
test('the ditch placard reveals supplies, survives refresh, and automatically opens for the warning',async t=>{
 const x=fixture(t);await x.reply(x.pending());
 const sign=x.get('.lwb-sign'),hud=x.get('#wbHud');
 assert.match(sign.textContent,/15:00.*16:00.*19:00.*20:00/);
 assert.equal(hud.hidden,true);assert.equal(x.get('.lwb-rule-badge').hidden,true);
 sign.click();assert.equal(hud.hidden,false);assert.equal(sign.getAttribute('aria-expanded'),'true');
 void x.api.refresh();await x.reply(x.pending());assert.equal(hud.hidden,false);
 x.get('.lwb-summon').click();await x.reply(x.pending('POST'));
 assert.equal(hud.hidden,false);assert.equal(sign.hidden,true);assert.ok(x.get('.lwb-boss-warning'));
 const swarm=x.getAll('.lwb-mosquito');assert.equal(swarm.length,6);
 assert.ok(swarm.every(n=>n.tagName==='I'&&n.getAttribute('aria-hidden')==='true'));
 x.advance(5000);x.store.sweepWorldBattles();void x.api.refresh();await x.reply(x.pending());
 assert.ok(x.get('.wbBoss'));assert.equal(x.get('.wbSlot').disabled,false);
 assert.equal(x.getAll('.lwb-mosquito').length,0);assert.equal(x.get('.lwb-boss-warning'),null);
});

test('one slow read is shared by polls, while an earlier GET cannot overwrite a successful pickup',async t=>{
 const x=fixture(t,{scene:'beach'});toThree(x);
 const first=x.pending(),read=x.api.refresh();
 void x.api.refresh();assert.equal(x.requests.length,1);
 await x.reply(first);await read;
 const slow=x.api.refresh(),old=x.pending(),outdated=x.execute(old);
 x.get('.lwb-icebomb').click();await x.reply(x.pending('POST'));
 await x.reply(old,outdated);await slow;
 assert.equal(x.profile.inventory.items[0][3],200);
 assert.match(x.get('.lwb-icebomb').title,/今日已领/);
 assert.match(x.get('.lwb-slip').textContent,/获得冰弹200个/);
});
test('a lost upstream reply is resolved only via an explicit retry of the original operation',async t=>{
 const x=fixture(t,{scene:'beach'});toThree(x);await x.reply(x.pending());
 x.get('.lwb-fireball').click();
 const first=x.pending('POST');x.execute(first);first.done=true;
 first.reject(Object.assign(Error('请求暂时失败'),{status:502}));await settle();
 assert.equal(x.get('.lwb-slip'),null);
 assert.equal(x.get('.lwb-icebomb').disabled,true);
 void x.api.refresh();await x.reply(x.pending('GET'));
 assert.equal(x.get('.lwb-icebomb').disabled,true);
 x.get('.lwb-retry').click();
 const retry=x.pending('POST');assert.deepEqual(retry.options.body,first.options.body);
 await x.reply(retry);x.get('.lwb-ok').click();
 assert.equal(x.get('.lwb-icebomb').disabled,false);
 assert.equal(x.profile.inventory.items[0][3],200);
});

test('using the live body chooses a stocked element, preserves the target across polls and shows only committed hits',async t=>{
 const x=fixture(t);await x.reply(x.pending());
 x.get('.lwb-sign').click();x.get('.lwb-supply-ice').click();await x.reply(x.pending('POST'));
 assert.match(x.get('.lwb-notice').textContent,/补给 10 发/);
 x.get('.lwb-summon').click();await x.reply(x.pending('POST'));
 assert.match(x.get('.lwb-boss-warning').textContent,/5 秒/);
 x.advance(5000);x.store.sweepWorldBattles();void x.api.refresh();await x.reply(x.pending());
 const boss=x.get('.wbBoss'),ammo=x.get('.s-ice'),gauge=x.get('#HPBar');
 assert.equal(gauge.style.width,'100%');assert.ok(x.get('.lwb-gas'));
 void x.api.refresh();await x.reply(x.pending());assert.equal(x.get('.wbBoss'),boss);assert.equal(x.get('.s-ice'),ammo);
 boss.click();const hit=x.pending('POST');
 assert.equal(hit.options.body.weapon,'icebomb');assert.equal(x.get('.lwb-hit-cloud'),null);
 assert.equal(gauge.style.width,'100%');await x.reply(hit);
 assert.equal(x.get('.wbBoss'),boss);assert.equal(x.get('.lwb-hit-count').textContent,'−15');
 assert.match(x.get('.lwb-notice').textContent,/命中/);assert.match(x.get('.lwb-hp-label').textContent,/165\/180/);
 assert.ok(x.get('.lwb-hit-cloud'));assert.ok(parseFloat(gauge.style.width)<100);
 assert.equal(x.profile.inventory.items[0][3],9);
 x.advance(180000);x.store.sweepWorldBattles();void x.api.refresh();await x.reply(x.pending());
 assert.equal(x.get('.wbBoss'),null);assert.ok(x.get('.lwb-boss-result'));
 x.advance(6001);void x.api.refresh();await x.reply(x.pending());
 assert.equal(x.get('.lwb-boss-result'),null);x.get('.lwb-sign').click();
 const start=x.get('.lwb-summon');assert.ok(start.disabled);assert.match(start.textContent,/休息中/);
});
test('the video hours belong to the ditch only and the manual maps still have a usable sign',async t=>{
 for(const scene of ['volcano','dinosaur']){
  const x=fixture(t,{scene});await x.reply(x.pending());
  const s=x.get('.lwb-sign');assert.doesNotMatch(s.textContent,/15:00|19:00/);
  s.click();assert.equal(x.get('#wbHud').hidden,false);assert.match(s.textContent,/点击召集/);
 }
});
test('wearing a shark hat does not silently switch camps or enter combat with the wrong hat',async t=>{
 const x=fixture(t);const r=x.pending(),state=x.execute(r);state.profile.outfit.hat='shark';
 await x.reply(r,state);x.get('.lwb-sign').click();
 assert.equal(x.get('.lwb-wear-camp').textContent,'戴上恐龙');
 assert.match(x.get('.lwb-rule-badge').textContent,/戴好阵营帽/);
 assert.equal(x.profile.outfit.hat,'shark');assert.equal(x.pending('POST'),undefined);
});

test('the guide can show the same supplies without calling a boss, buying anything or toggling them off',async t=>{
 const x=fixture(t);x.api.openSupplies();await x.reply(x.pending());
 const panel=x.get('#wbHud');assert.equal(panel.hidden,false);
 x.api.openSupplies();assert.equal(panel.hidden,false);
 assert.equal(x.pending('POST'),undefined);x.api.close();assert.equal(panel.hidden,true);
 x.change({scene:'8'});x.api.openSupplies();assert.equal(x.get('#wbHud'),null);
});

test('雷区英雄榜按需看榜，刷新、重试、关榜、转场均不影响传雷和角色资料',async t=>{
 const x=fixture(t,{scene:'boomzone'});await x.reply(x.pending());
 assert.match(x.get('.lwb-saolei-panel').textContent,/扫雷幸存奖励/);
 const stone=x.get('.lwb-stone');assert.ok(stone);assert.equal(x.requests.length,1);
 const old=x.adoptions.length;
 stone.click();const r=x.pending();assert.equal(r.path,'/api/world-battles/heroes');assert.equal(r.options.adoptProfile,false);
 const data={scope:x.context,top:[{name:'<b>小紫</b>',wins:3,mine:true}],me:{rank:1,wins:3},teams:{purple:2,red:1}};
 await x.reply(r,data);const panel=x.get('.lwb-heroes');assert.match(panel.textContent,/<b>小紫<\/b>/);
 assert.match(panel.textContent,/第 1 名/);assert.equal(x.adoptions.length,old);
 x.api.refresh();await x.reply(x.pending());assert.equal(x.get('.lwb-heroes'),panel);assert.equal(x.requests.length,3);
 x.get('.lwb-heroes-refresh').click();await x.reject(x.pending());assert.match(panel.textContent,/重试/);
 x.get('.lwb-heroes-refresh').click();const late=x.pending();x.get('.lwb-heroes-close').click();await x.reply(late,data);
 assert.equal(x.get('.lwb-heroes'),null);
 stone.click();const wrong=x.pending();await x.reply(wrong,{...data,scope:{...x.context,server:2}});assert.doesNotMatch(x.get('.lwb-heroes').textContent,/小紫/);
 x.get('.lwb-heroes-refresh').click();const cross=x.pending();x.change({scene:'ditch'});await x.reply(cross,data);
 assert.equal(x.get('.lwb-stone'),null);assert.equal(x.get('.lwb-heroes'),null);assert.ok(!x.pending('POST'));
});

test('洞内直接显示弹药，操作绑定洞号和站台，切走后旧按钮不能发起新购买',async t=>{
 const x=fixture(t,{scene:'mos03'});await x.reply(x.pending());
 assert.equal(x.get('#wbHud').hidden,false);
 assert.ok(x.get('#localWorldBattles').classList.contains('mos-den'));
 const supply=x.get('.lwb-supply-fire');supply.click();
 const req=x.pending('POST');
 assert.equal(req.options.body.den,'mos03');assert.equal(req.options.body.station,1);
 await x.reply(req);
 assert.equal(x.get('.s-fire').getAttribute('aria-label'),'1 火球，剩余10发');
 supply.click();assert.equal(x.pending('POST'),undefined);
 const start=x.get('.lwb-summon');start.click();await x.reply(x.pending('POST'));
 assert.ok(x.get('.lwb-time'));
 const stale=x.get('.lwb-supply-ice');x.change({scene:'mosNest'});stale.click();
 assert.equal(x.pending('POST'),undefined);assert.equal(x.get('#wbHud'),null);
});

test('选洞时人物只在石阶前活动，不钻进洞门背后',async t=>{
 const x=fixture(t,{scene:'mosNest'});await x.reply(x.pending());
 assert.deepEqual(copy(x.api.clipWalk('mosNest',{x:501,y:498},{x:70,y:276})),{x:184,y:493});
 assert.deepEqual(copy(x.api.clipWalk('mosNest',{x:600,y:510},{x:944,y:558})),{x:929,y:520});
 assert.equal(x.get('#wbHud'),null);
});

test('堂巨蚊洞只采纳本堂当前连接的回执，切堂后不会用上一次的弹药按钮',async t=>{
 const x=fixture(t,{scene:'hmos'}),room={teamId:7,owner:'1234567'};
 const reply=(r,teamId=7,online=true)=>{
  const v=x.execute(r);
  Object.assign(v.worldBattles.scope,{owner:room.owner,teamId,online});
  Object.assign(v.profile,{visitTeamId:teamId,visitOwner:room.owner});
  return x.reply(r,v);
 };
 const initial=x.pending();x.change(room);await reply(initial);
 await reply(x.pending(),8);assert.equal(x.adoptions.length,0);
 x.api.refresh();await reply(x.pending(),7,false);assert.equal(x.adoptions.length,0);
 x.api.refresh();await reply(x.pending());assert.equal(x.adoptions.length,1);
 const stale=x.get('.lwb-supply-fire');stale.click();
 const buy=x.pending('POST');
 assert.equal(buy.options.body.teamId,7);assert.equal(buy.options.body.den,'hmos');
 x.change({teamId:8});stale.click();await x.reject(buy);await reply(x.pending(),8);
 assert.equal(x.pending('POST'),undefined);assert.equal(x.get('.lwb-notice'),null);
});

test('巨石阵圆盘初次选阵营，已加入时进任务，左下头骨保留领帽入口',async t=>{
  const x=fixture(t,{scene:'stonehenge'}),opened=[];
  x.window.BoxGame={openIsland:(...args)=>opened.push(args)};
  x.api.openCamp(true);await x.reply(x.pending());
  assert.deepEqual(opened,[['tasks','阵营复活任务']]);
  x.api.openCamp();assert.ok(x.get('#stonehengeCampPanel'));
  x.api.close();x.change({scene:'beach'});x.api.openCamp(true);assert.equal(opened.length,1);
  const y=fixture(t,{scene:'stonehenge'});
  y.db.exec('DELETE FROM world_battle_camps');
  y.window.BoxGame={openIsland:()=>assert.fail('未加入阵营')};
  await y.reply(y.pending());y.api.openCamp(true);
  assert.ok(y.get('.lwb-camp-choice'));assert.match(y.get('.lwb-camp-status').textContent,/选择阵营/);
});
test('圆盘等待读取阵营时切走，不跟到下一间房',async t=>{
  const x=fixture(t,{scene:'stonehenge'});
  x.window.BoxGame={openIsland:()=>assert.fail('不应打开')};
  const old=x.pending();x.api.openCamp(true);x.change({scene:'beach'});await x.reply(old);
  assert.ok(!x.get('#stonehengeCampPanel'));
});

async function finishMosquito(t,scene='dinosaur'){
 const x=fixture(t,{scene});await x.reply(x.pending());
 if(scene==='dinosaur')x.get('.lwb-sign').click();
 for(let i=0;i<2;i++){x.get('.lwb-supply-fire').click();await x.reply(x.pending('POST'));}
 x.get('.lwb-summon').click();await x.reply(x.pending('POST'));
 x.advance(5000);x.store.sweepWorldBattles();void x.api.refresh();await x.reply(x.pending());
 for(let i=0;i<12;i++){
  if(i)x.advance(601);
  x.get('.wbBoss').click();await x.reply(x.pending('POST'));
 }
 return x;
}
test('点击巨蚊兽残骸，回执中断后沿用原场次和请求号，重发只拾取一次',async t=>{
 const x=await finishMosquito(t);
 assert.equal(x.get('.lwb-den-ranking'),null);
 const target=x.get('.lwb-remains');assert.match(target.getAttribute('aria-label'),/土贝/);
 void x.api.refresh();await x.reply(x.pending());assert.equal(x.get('.lwb-remains'),target);
 target.click();const first=x.pending('POST'),sent=first.options.body;
 assert.equal(sent.action,'boss-loot');assert.equal(sent.item,'12079');assert.equal(sent.scene,'dinosaur');
 const answer=x.execute(first);
 assert.equal(answer.receipt.bossId,sent.bossId);assert.equal(answer.worldBattles.boss.myLoot,null);
 await x.reject(first);assert.ok(x.get('.lwb-retry'));
 x.get('.lwb-retry').click();const second=x.pending('POST');assert.deepEqual(second.options.body,sent);
 await x.reply(second);assert.equal(x.get('.lwb-remains'),null);
 assert.equal(x.profile.inventory.items.find(row=>row[1]==='12079')[3],1);
 assert.match(x.get('.lwb-notice').textContent,/未重复领取/);
});
test('残骸有一分钟拾取期，错误的战利品回执不会被当成成功',async t=>{
 const x=await finishMosquito(t);
 x.advance(59999);void x.api.refresh();await x.reply(x.pending());assert.ok(x.get('.lwb-remains'));
 x.advance(1);void x.api.refresh();await x.reply(x.pending());assert.equal(x.get('.lwb-remains'),null);
 const y=await finishMosquito(t);
 y.get('.lwb-remains').click();const first=y.pending('POST'),bad=y.execute(first);bad.receipt.item='12110';
 await y.reply(first,bad);assert.ok(y.get('.lwb-retry'));
 assert.ok(!y.profile.inventory.items.some(row=>row[1]==='12079'));
});

async function armBoss(t){
 const x=fixture(t);await x.reply(x.pending());
 x.get('.lwb-sign').click();
 for(const type of ['fire','ice']){x.get('.lwb-supply-'+type).click();await x.reply(x.pending('POST'));}
 x.get('.lwb-summon').click();await x.reply(x.pending('POST'));
 x.advance(5000);x.store.sweepWorldBattles();void x.api.refresh();await x.reply(x.pending());
 return x;
}
test('数字键或图标先选弹，点击巨蚊兽才发射。变色保留弹种和警告，收到确认再显示回血',async t=>{
 const x=await armBoss(t),boss=x.get('.wbBoss');
 const key=(code,extra={})=>x.key({key:code,preventDefault(){},...extra});
 key('1',{repeat:true});key('2',{isComposing:true});key('1',{target:{closest:()=>true}});
 assert.equal(x.get('.s-fire').getAttribute('aria-pressed'),'false');
 key('2');assert.equal(x.get('.s-ice').getAttribute('aria-pressed'),'true');assert.equal(x.pending('POST'),undefined);
 boss.click();const req=x.pending('POST');assert.equal(req.options.body.aimPhase,'norm');
 assert.equal(req.options.body.weapon,'icebomb');await x.reply(req);
 x.advance(9000);void x.api.refresh();await x.reply(x.pending());
 assert.equal(x.get('.s-ice').dataset.mismatch,'true');
 assert.match(x.get('.lwb-rule-badge').textContent,/会让它回血/);assert.equal(x.get('.wbBoss'),boss);
 boss.click();const heal=x.pending('POST');assert.equal(heal.options.body.aimPhase,'ice');
 assert.equal(x.get('.lwb-heal'),null);await x.reply(heal);assert.equal(x.get('.lwb-heal').textContent,'+15');
 assert.equal(x.get('#HPBar').style.width,'100%');assert.match(x.get('.lwb-notice').textContent,/回血/);
 x.get('.s-fire').click();assert.equal(x.get('.s-fire').getAttribute('aria-pressed'),'true');
 assert.equal(x.get('.s-ice').getAttribute('aria-pressed'),'false');
 key('1');assert.equal(x.get('.s-fire').getAttribute('aria-pressed'),'false');
 assert.equal(x.pending('POST'),undefined);x.advance(600);boss.click();
 assert.ok(!Object.hasOwn(x.pending('POST').options.body,'aimPhase'));
});
test('错误回血回执不展示结果，补查复用原请求，切场景后清空所选弹种',async t=>{
 const x=await armBoss(t);
 x.get('.s-fire').click();x.get('.wbBoss').click();
 const req=x.pending('POST'),bad=x.execute(req);
 bad.receipt.healed=12;await x.reply(req,bad);
 assert.ok(x.get('.lwb-retry'));assert.equal(x.get('#HPBar').style.width,'100%');
 assert.equal(x.get('.lwb-hit-count'),null);
 x.get('.lwb-retry').click();const r=x.pending('POST');
 assert.deepEqual(r.options.body,req.options.body);await x.reply(r);
 assert.match(x.get('.lwb-notice').textContent,/原射击已确认/);
 assert.equal(x.get('.lwb-hit-count'),null);assert.match(x.get('.lwb-hp-label').textContent,/165/);
 x.change({scene:'beach'});x.change({scene:'ditch'});await x.reply(x.requests.at(-1));
 assert.equal(x.get('.s-fire').getAttribute('aria-pressed'),'false');
});

test('火焰山可同时拾取火球和召集巨蚊兽，回执丢失按原号核对，实战只消耗一发',async t=>{
 const x=fixture(t,{scene:'volcano'}),get=()=>x.get('.lwb-loose');
 for(let i=0;i<12;i++){
  if(i)x.api.refresh();
  await x.reply(x.pending());
  if(get())break;
  x.advance(600000);
 }
 assert.equal(get().getAttribute('aria-label'),'拾取火球一枚');
 const n=x.getAll('.lwb-loose').length;
 x.get('.lwb-sign').click();assert.equal(x.get('#wbHud').hidden,false);
 get().click();const r=x.pending('POST');assert.equal(r.options.body.scene,'volcano');
 assert.equal(r.options.body.weapon,'fireball');
 x.execute(r);await x.reject(r);
 x.get('.lwb-retry').click();const again=x.pending('POST');
 assert.deepEqual(again.options.body,r.options.body);await x.reply(again);
 assert.equal(x.getAll('.lwb-loose').length,n-1);
 assert.equal(x.profile.coins,3000);
 assert.match(x.get('.lwb-notice').textContent,/火球/);
 x.get('.lwb-summon').click();await x.reply(x.pending('POST'));
 x.advance(5000);x.store.sweepWorldBattles();x.api.refresh();await x.reply(x.pending());
 x.get('.wbBoss').click();const hit=x.pending('POST');assert.equal(hit.options.body.weapon,'fireball');
 const reply=x.execute(hit);assert.equal(reply.worldBattles.ammo.fireball,0);await x.reply(hit,reply);
 assert.match(x.get('.lwb-hp-label').textContent,/165\/180/);
 assert.equal(x.getAll('.lwb-loose').length,n-1);
});

test('大中小洞的建议人数、单人提示和计时按服务端快照显示，不改变实际伤害',async t=>{
 for(const [scene,size,players,hp] of [['mos08','小型',10,180],['mos09','中型',20,360],['mos12','大型',30,540]]){
  const x=fixture(t,{scene});await x.reply(x.pending());
  const info=x.get('.lwb-den-tip');
  assert.match(info.textContent,new RegExp(size+'.*'+players+'人.*10分钟.*可单人'));
  x.get('.lwb-supply-fire').click();await x.reply(x.pending('POST'));
  x.get('.lwb-summon').click();await x.reply(x.pending('POST'));
  x.advance(5000);x.store.sweepWorldBattles();x.api.refresh();await x.reply(x.pending());
  assert.match(x.get('.lwb-time').textContent,/10:00/);
  x.get('.wbBoss').click();await x.reply(x.pending('POST'));
  assert.match(x.get('.lwb-hp-label').textContent,new RegExp((hp-15)+'/'+hp));
  x.advance(181000);x.api.refresh();await x.reply(x.pending());
  assert.match(x.get('.lwb-time').textContent,/6:59/);
  x.advance(419000);x.store.sweepWorldBattles();x.api.refresh();await x.reply(x.pending());
  assert.equal(x.get('.wbBoss'),null);
  assert.match(x.get('.lwb-summon').textContent,/休息/);
 }
});

test('随变色播报口令，自动射击跨过变色由服务端换弹，只采纳核对过的实扣回执',async t=>{
 const x=await armBoss(t),boss=x.get('.wbBoss'),call=x.get('.lwb-element-call');
 assert.equal(call.getAttribute('role'),'status');assert.match(call.textContent,/两种/);
 x.advance(9000);x.api.refresh();await x.reply(x.pending());
 assert.match(call.textContent,/冰.*火球/);assert.equal(x.get('.lwb-element-call'),call);
 boss.click();const pending=x.pending('POST'),q=pending.options.body;
 assert.equal(q.auto,true);assert.equal(q.weapon,'fireball');assert.equal(q.aimPhase,undefined);
 x.advance(9000);const data=x.execute(pending);
 assert.equal(data.receipt.weapon,'icebomb');assert.equal(data.receipt.phase,'fire');
 const malformed=copy(data);malformed.receipt.weapon='fireball';await x.reply(pending,malformed);
 assert.ok(x.get('.lwb-retry'));assert.match(x.get('.lwb-hp-label').textContent,/180\/180/);
 x.get('.lwb-retry').click();const again=x.pending('POST');assert.deepEqual(again.options.body,q);
 await x.reply(again);
 assert.match(x.get('.lwb-notice').textContent,/原射击.*冰弹命中/);
 assert.match(call.textContent,/火.*冰弹/);assert.match(x.get('.lwb-hp-label').textContent,/165\/180/);
 assert.equal(x.get('.s-ice').getAttribute('aria-label'),'2 冰弹，剩余9发');
 assert.equal(x.get('.s-fire').getAttribute('aria-label'),'1 火球，剩余10发');
 assert.equal(x.get('.lwb-hit-cloud'),null);
 x.advance(600);x.get('.s-fire').click();boss.click();const manual=x.pending('POST');
 assert.equal(manual.options.body.aimPhase,'fire');assert.equal(manual.options.body.auto,undefined);
 await x.reply(manual);assert.match(x.get('.lwb-notice').textContent,/回血/);
});

test('毒气预警不挡射击，命中期间只停用攻击，脱离场景时清空绿圈',async t=>{
 const x=fixture(t,{scene:'mos08'});await x.reply(x.pending());
 x.get('.lwb-supply-fire').click();await x.reply(x.pending('POST'));
 x.get('.lwb-summon').click();await x.reply(x.pending('POST'));
 x.advance(5000);x.store.sweepWorldBattles();
 const gas=async state=>{
  x.api.refresh();const r=x.pending(),data=x.execute(r);
  data.worldBattles.boss.myGas=state?{state,x:808,y:503,radius:68,until:data.worldBattles.now+4000}:null;
  await x.reply(r,data);
 };
 await gas('warning');
 const target=x.get('.wbBoss'),zone=x.get('.lwb-gas-zone');
 assert.equal(target.disabled,false);assert.equal(zone.style.left,'740px');assert.equal(zone.style.top,'435px');
 assert.match(x.get('.lwb-gas-tip').textContent,/躲开/);
 await gas('caught');assert.equal(target.disabled,true);
 target.click();assert.equal(x.pending('POST'),undefined);
 assert.equal(x.get('.lwb-supply-ice').disabled,false);
 assert.match(x.get('.lwb-gas-tip').textContent,/秒后再射击/);
 await gas(null);assert.equal(target.disabled,false);assert.equal(x.get('.lwb-gas-tip'),null);
 await gas('dodged');assert.equal(target.disabled,false);assert.match(x.get('.lwb-gas-tip').textContent,/躲过/);
 x.change({scene:'mosNest'});assert.equal(x.get('.lwb-gas-zone'),null);
});

test('巨蚊洞战报与遗骸可同时看，拾取不消榜，休息期满清除',async t=>{
 const x=await finishMosquito(t,'mos06');
 const card=x.get('.lwb-den-ranking');assert.ok(card);
 assert.match(card.textContent,/本场前三.*1 人参战/);
 assert.match(card.textContent,/我的伤害 180 · 第 1 名/);
 assert.equal(card.querySelector('.is-me').dataset.rank,'1');
 x.get('.lwb-remains').click();await x.reply(x.pending('POST'));
 assert.equal(x.get('.lwb-den-ranking'),card);
 x.advance(61000);void x.api.refresh();await x.reply(x.pending());
 assert.equal(x.get('.lwb-den-ranking'),card);
 x.advance(240000);void x.api.refresh();await x.reply(x.pending());
 assert.equal(x.get('.lwb-den-ranking'),null);
});
