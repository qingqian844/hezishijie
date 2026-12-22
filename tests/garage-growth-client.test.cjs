const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite');
const source=['entry','growth'].map(part=>fs.readFileSync(path.join(__dirname,'../public/legacy/local-garage-'+part+'.js'),'utf8')).join('\n'),settle=()=>new Promise(resolve=>setImmediate(resolve));
async function setup({coins=3000,claimed=false}={}){
 const {createGarageStore}=await import('../server/garage-store.mjs'),db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
 let profile={account:'1000001',revision:0,coins,inventory:{transports:[['f6','交通工具']]},outfit:{hat:'f6'}},time=100000,serial=0,deferred=false;const requests=[],intervals=new Map(),events={},errors=[];let intervalId=0,transportCalls=0,stops=0;
 db.prepare('INSERT INTO users VALUES(?,?)').run(profile.account,JSON.stringify(profile));
 const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=a=>JSON.parse(one('SELECT profile FROM users WHERE account=?',a).profile),transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}},persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
 const store=createGarageStore({db,one,run,requireProfile,transaction,persist,now:()=>time,uuid:()=>`garage-${++serial}`,random:min=>min});if(claimed)profile=store.garageAction(profile.account,{action:'claimStarter'}).profile;
 const descendants=node=>node.children.flatMap(child=>[child,...descendants(child)]);
 function matches(node,selector){if(selector[0]==='.')return node.className.split(/\s+/).includes(selector.slice(1));if(selector[0]==='#')return node.id===selector.slice(1);if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;if(selector==='[tabindex="0"]')return node.tabIndex===0;if(selector==='[data-unlock-at]')return node.dataset.unlockAt!==undefined;return node.tagName===selector;}
 class Element{
  constructor(tag='div'){this.tagName=tag;this.children=[];this.parent=null;this.className='';this.dataset={};this.style={};this.attributes={};this.events={};this.disabled=false;this.isConnected=false;this._text='';}
  append(...nodes){for(const n of nodes){n.parent=this;n.isConnected=true;this.children.push(n);}}
  replaceChildren(...nodes){for(const n of this.children){n.isConnected=false;n.parent=null;}this.children=[];this._text='';this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);this.parent=null;this.isConnected=false;}
  set textContent(value){this.replaceChildren();this._text=String(value);}get textContent(){return this._text+this.children.map(n=>n.textContent).join('');}
  setAttribute(k,v){this.attributes[k]=String(v);}getAttribute(k){return this.attributes[k]??null;}
  addEventListener(k,fn){(this.events[k]??=[]).push(fn);}focus(){document.activeElement=this;}
  querySelectorAll(s){const a=descendants(this).filter(n=>s.split(',').some(x=>matches(n,x)));return{length:a.length,forEach:f=>a.forEach(f),[Symbol.iterator]:function*(){yield*a;}};}
  querySelector(s){return[...this.querySelectorAll(s)][0]||null;}
  click(){if(!this.disabled)for(const f of this.events.click||[])f({preventDefault(){},stopPropagation(){}});}
 }
 const body=new Element('body');body.isConnected=true;const opener=new Element('button');body.append(opener);const map=new Element();map.id='mapContainer';body.append(map);
 const document={body,activeElement:opener,createElement:tag=>new Element(tag),querySelector:s=>body.querySelector(s)};
 const context={document,Date:{now:()=>time},console,setInterval:fn=>{intervals.set(++intervalId,fn);return intervalId;},clearInterval:id=>intervals.delete(id),addEventListener:(n,fn)=>events[n]=fn,BoxAPI:{getProfile:()=>profile,adopt:p=>{profile=p;context.BoxGarageGrowth.onProfile(p);},request:(url,options={})=>{
  const account=profile.account,row={url,options};requests.push(row);const execute=()=>{try{return Promise.resolve(url==='/api/garage'?store.getGarage(account):store.garageAction(account,options.body));}catch(e){return Promise.reject(e);}};
  if(deferred&&(options.method||deferred==='all'))return new Promise((resolve,reject)=>{row.resolve=()=>execute().then(resolve,reject);row.reject=reject;});return execute();
 }}};context.window=context;
 vm.runInNewContext(source,context);const api=context.BoxGarageGrowth;api.init({profile,onOpenTransport:()=>transportCalls++,stopMovement:()=>stops++,onError:e=>errors.push(e)});
 const get=s=>document.querySelector(s),button=label=>[...body.querySelectorAll('button')].find(n=>n.textContent===label);
 return{api,context,store,db,get,button,requests,intervals,events,errors,opener,get profile(){return profile;},get saved(){return requireProfile('1000001');},get stops(){return stops;},get transportCalls(){return transportCalls;},defer:v=>deferred=v,advance(ms){time+=ms;for(const fn of [...intervals.values()])fn();},adopt(p){profile=p;api.onProfile(p);}};
}
test('open reads true garage state and gift is submitted once without optimistic car, coins or old transport changes',async()=>{
 const e=await setup();e.api.open();await settle();assert.equal(e.stops,1);assert.equal(e.api.state.cars.length,0);e.defer(true);e.button('领取赛车装备').click();e.button('领取赛车装备').click();assert.equal(e.requests.filter(r=>r.options.body?.action==='claimStarter').length,1);assert.equal(e.saved.coins,3000);assert.equal(e.api.state.cars.length,0);
 e.requests.at(-1).resolve();await settle();assert.equal(e.api.state.cars[0].id,'appleCar');assert.equal(e.profile.coins,3000);assert.equal(e.profile.outfit.hat,'f6');assert.equal(e.profile.inventory.transports.length,1);
});
test('denied starter preserves actual state, unfreezes controls and supports a real retry',async()=>{
 const e=await setup();e.api.open();await settle();e.defer(true);e.button('领取赛车装备').click();e.requests.at(-1).reject(Error('装备尚未批准'));await settle();assert.equal(e.api.state.cars.length,0);assert.equal(e.get('.garage-growth-status').textContent,'装备尚未批准');assert.equal(e.button('领取赛车装备').disabled,false);e.defer(false);e.button('领取赛车装备').click();await settle();assert.equal(e.api.state.cars.length,1);
});
test('six training cards expose actual level locks, start a real one-minute training and claim +20 only after maturity',async()=>{
 const e=await setup({claimed:true});e.api.openModes();await settle();const buttons=[...e.get('.garage-growth-training-drawer').querySelectorAll('button')];assert.equal(buttons.length,6);assert.equal(buttons.filter(b=>!b.disabled).length,1);buttons[0].click();await settle();assert.equal(e.api.mode,'training');assert.equal(e.api.state.training.readyAt-e.api.state.training.startedAt,60000);assert.equal(e.api.state.cars[0].xp,0);assert.equal(e.button('训练完成，返回车库').disabled,true);
 e.advance(59999);assert.equal(e.button('训练完成，返回车库').disabled,true);e.advance(1);assert.equal(e.button('训练完成，返回车库').disabled,false);e.button('训练完成，返回车库').click();await settle();assert.equal(e.api.mode,'garage');assert.equal(e.api.state.cars[0].xp,20);assert.equal(e.get('.garage-growth-xp-float').textContent,'经验+20');assert.equal(e.intervals.size,0);
});
test('quick finish cannot fake a gift crystal; supply purchase spends true coins and pending actions freeze duplicates',async()=>{
 const e=await setup({claimed:true});e.api.openModes();await settle();e.button('训练').click();await settle();e.button('快速完成 · 1蛋晶').click();await settle();assert.equal(e.api.mode,'training');assert.equal(e.api.state.cars[0].xp,0);assert.match(e.get('.garage-growth-status').textContent,/蛋晶不足/);
 e.button('补给蛋晶').click();e.defer(true);const rows=[...e.get('.garage-growth-supply-list').querySelectorAll('button')];rows[2].click();rows[2].click();assert.equal(e.requests.filter(r=>r.options.body?.action==='buySupply').length,1);assert.equal(e.profile.coins,3000);e.requests.at(-1).resolve();await settle();assert.equal(e.profile.coins,2980);assert.equal(e.api.state.eggCrystals,1);
 e.defer(false);e.button('返回车库').click();e.button('继续训练').click();e.button('快速完成 · 1蛋晶').click();assert.equal(e.api.state.eggCrystals,1);e.button('取消').click();assert.equal(e.api.state.eggCrystals,1);e.button('快速完成 · 1蛋晶').click();e.button('确定').click();await settle();assert.equal(e.api.mode,'garage');assert.equal(e.api.state.cars[0].xp,20);assert.equal(e.api.state.eggCrystals,0);
});
test('closing and scene change during a confirmed mutation adopt returned truth without reopening or retaining timers',async()=>{
 const e=await setup({claimed:true});e.api.openModes();await settle();e.defer(true);e.button('训练').click();const req=e.requests.at(-1);e.api.sceneChanged();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);req.resolve();await settle();assert.equal(e.api.visible,false);assert.ok(e.api.state.training);assert.equal(e.saved.coins,3000);assert.equal(e.intervals.size,0);
});
test('an older read and a switched-account write cannot import another garage or wallet',async()=>{
 const e=await setup();e.defer('all');e.api.open();const read=e.requests.at(-1);e.api.close();read.resolve();await settle();assert.equal(e.api.state,null);
 e.defer(false);e.api.open();await settle();e.defer(true);e.button('领取赛车装备').click();const write=e.requests.at(-1);e.adopt({account:'1000002',revision:0,coins:123,inventory:{transports:[]},outfit:{hat:'default'}});write.resolve();await settle();assert.equal(e.api.visible,false);assert.equal(e.api.state,null);assert.equal(e.profile.account,'1000002');assert.equal(e.profile.coins,123);
});
test('race animation uses server durations and cannot finish early; only the returned placement/reward is shown',async()=>{
 const e=await setup({claimed:true});e.api.openRaceGuide();await settle();e.button('单人比赛').click();await settle();assert.equal(e.api.mode,'race');assert.equal([...e.get('.garage-growth-race-track').querySelectorAll('img')].length,4);assert.equal(e.button('查看比赛结果').disabled,true);assert.equal(e.api.state.race.status,'active');
 const r=e.api.state.race;e.advance(r.readyAt-r.startedAt);assert.equal(e.button('查看比赛结果').disabled,false);e.defer(true);e.button('查看比赛结果').click();assert.equal(e.profile.coins,3000);const req=e.requests.at(-1);assert.deepEqual(Object.keys(req.options.body).sort(),['action','raceId']);req.resolve();await settle();assert.equal(e.api.state.race.status,'finished');assert.match(e.get('.garage-growth-race-result').textContent,/第 1 名/);assert.equal(e.profile.coins,3015);assert.equal(e.intervals.size,0);
});
test('garage guide retains eight slots and tutorial status comes from real training/racing events',async()=>{
 const e=await setup({claimed:true});e.api.openGuide();await settle();assert.equal([...e.get('.garage-growth-guide-grid').querySelectorAll('button')].length,2);assert.equal([...e.get('.garage-growth-guide-grid').querySelectorAll('.garage-growth-guide-empty')].length,6);assert.match(e.get('.garage-growth-guide-grid').textContent,/小车训练开始了解/);assert.equal(e.api.state.tutorial.trained,false);e.api.openIntro();await settle();e.button('下一步').click();await settle();e.button('点击小车，开始训练').click();await settle();assert.equal(e.api.state.tutorial.trained,false);
});
test('keyboard/focus isolation, transport handoff, close and pagehide do not purchase or fake training',async()=>{
 const e=await setup({claimed:true});e.api.open();await settle();const layer=e.get('.garage-growth-layer');let stopped=false;layer.onkeydown({key:'ArrowLeft',stopPropagation(){stopped=true;}});assert.equal(stopped,true);e.button('交通工具').click();assert.equal(e.api.visible,false);assert.equal(e.transportCalls,1);assert.equal(e.profile.outfit.hat,'f6');assert.equal(e.context.document.activeElement,e.opener);
 e.api.openModes();await settle();e.button('训练').click();await settle();assert.equal(e.intervals.size,1);e.events.pagehide();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);assert.equal(e.api.state.cars[0].xp,0);
});

test('recorded task progresses only after real mature collection and waits for its server receipt before showing rewards',async()=>{
 const e=await setup({claimed:true}),account=e.profile.account;e.store.garageAction(account,{action:'installToolbox'});e.api.openTasks();await settle();assert.equal(e.get('.garage-growth-task-name').textContent,'初来乍到');assert.equal(e.get('.garage-growth-task-progress').textContent,'0/1');assert.equal(e.button('完成任务').disabled,true);
 e.advance(60000);e.store.garageAction(account,{action:'collectEnergy'});await e.api.refresh();assert.equal(e.get('.garage-growth-task-progress').textContent,'已完成');assert.equal(e.button('完成任务').disabled,false);const before=e.api.state.energy;
 e.defer(true);e.button('完成任务').click();e.button('完成任务').click();assert.equal(e.requests.filter(r=>r.options.body?.action==='claimTask').length,1);assert.equal(e.api.state.energy,before);assert.equal(e.get('.garage-growth-task-receipt'),null);
 e.requests.at(-1).resolve();await settle();assert.equal(e.api.state.energy,before+200);assert.equal(e.get('.garage-growth-task-name').textContent,'白手起家');assert.equal(e.get('.garage-growth-task-progress').textContent,'0/1');assert.match(e.get('.garage-growth-task-receipt').textContent,/能量\+200/);assert.equal(e.profile.coins,3000);
});
test('rejected task claims preserve ready state, and a later success after close never resurrects the dialog or upgrade overlay',async()=>{
 const e=await setup({claimed:true}),account=e.profile.account;e.store.garageAction(account,{action:'installToolbox'});e.advance(60000);e.store.garageAction(account,{action:'collectEnergy'});e.api.openTasks();await settle();e.defer(true);e.button('完成任务').click();e.requests.at(-1).reject(Error('请求暂时失败'));await settle();assert.equal(e.button('完成任务').disabled,false);assert.equal(e.api.state.tasks.active.ready,true);assert.equal(e.api.state.tasks.claimed.length,0);
 e.button('完成任务').click();const request=e.requests.at(-1);e.api.close();request.resolve();await settle();assert.equal(e.api.visible,false);assert.equal(e.api.state.tasks.claimed.length,1);assert.equal(e.get('.garage-growth-level-up'),null);assert.equal(e.get('.garage-growth-task-receipt'),null);assert.equal(e.intervals.size,0);
});
test('task-triggered real level-up displays its new training mode and closes cleanly on a scene transition',async()=>{
 const e=await setup({claimed:true}),account=e.profile.account;e.store.garageAction(account,{action:'installToolbox'});e.advance(60000);e.store.garageAction(account,{action:'collectEnergy'});const raw=JSON.parse(e.db.prepare('SELECT data FROM garage_state WHERE account=?').get(account).data);raw.xp=595;e.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(raw),account);
 e.api.openTasks();await settle();e.button('完成任务').click();await settle();assert.equal(e.api.state.level,4);assert.match(e.get('.garage-growth-level-up').textContent,/车库升级到 4 级/);assert.match(e.get('.garage-growth-unlock-card').textContent,/弯道训练/);assert.equal(e.context.document.activeElement,e.button('知道了'));e.api.sceneChanged();assert.equal(e.get('.garage-growth-level-up'),null);assert.equal(e.intervals.size,0);
});
test('garage production bubble unlocks by server time and advances exactly one collection before relocking',async()=>{
 const e=await setup({claimed:true}),account=e.profile.account;e.store.garageAction(account,{action:'installToolbox'});e.api.open();await settle();assert.equal(e.get('.garage-growth-production-bubble').disabled,true);e.advance(60000);assert.equal(e.get('.garage-growth-production-bubble').disabled,false);
 e.get('.garage-growth-production-bubble').click();await settle();assert.equal(e.api.state.tasks.active.progress,1);assert.equal(e.get('.garage-growth-production-bubble').disabled,true);e.get('.garage-growth-production-bubble').click();assert.equal(e.requests.filter(r=>r.options.body?.action==='collectEnergy').length,1);e.api.close();assert.equal(e.intervals.size,0);
});
