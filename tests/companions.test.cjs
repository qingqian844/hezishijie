const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {DatabaseSync}=require('node:sqlite');
const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-companions.js'),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
async function setup(initial={},services={}){
  const {createSpiritStore}=await import('../server/spirit-store.mjs');const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(account TEXT PRIMARY KEY,profile TEXT NOT NULL);CREATE TABLE claims(account TEXT,claim TEXT,claimed_at INTEGER,PRIMARY KEY(account,claim));');
  let state={account:'1000001',revision:0,coins:3000,inventory:{spirits:[],transports:[]},outfit:{hat:'default'},spirit:null,...initial},time=100000,serial=0;
  db.prepare('INSERT INTO users VALUES(?,?)').run(state.account,JSON.stringify(state));
  const one=(s,...a)=>db.prepare(s).get(...a),run=(s,...a)=>db.prepare(s).run(...a),requireProfile=account=>JSON.parse(one('SELECT profile FROM users WHERE account=?',account).profile),transaction=fn=>{db.exec('BEGIN IMMEDIATE');try{const out=fn();db.exec('COMMIT');return out;}catch(e){db.exec('ROLLBACK');throw e;}},persist=p=>{p.revision=requireProfile(p.account).revision+1;run('UPDATE users SET profile=? WHERE account=?',JSON.stringify(p),p.account);};
  const store=createSpiritStore({...services,db,one,run,transaction,requireProfile,persist,getLiveActor:account=>({owner:context.BoxScenes?.scenes?.[state.scene]?.mirrorFrom?'':account,scene:state.scene,server:state.server}),now:()=>time,uuid:()=>`instance-${++serial}`,random:services.random||(()=>0)});
  const listeners={},requests=[],equipment=[],errors=[],intervals=new Map();let intervalIndex=0,deferWrites=false;
  function descendants(node){return node.children.flatMap(child=>[child,...descendants(child)]);}
  function matches(node,selector){if(selector.startsWith('.'))return node.className.split(/\s+/).includes(selector.slice(1));if(selector.startsWith('#'))return node.id===selector.slice(1);if(selector==='button:not(:disabled)')return node.tagName==='button'&&!node.disabled;if(selector==='[tabindex="0"]')return node.tabIndex===0;if(selector==='[id]')return !!node.id;if(selector==='[data-ready-at]')return node.dataset.readyAt!==undefined;if(selector==='[data-unlock-at]')return node.dataset.unlockAt!==undefined;return node.tagName===selector;}
  class Element{
    constructor(tag='div'){this.tagName=tag;this.children=[];this.parentNode=null;this.attributes={};this.dataset={};this.style={setProperty(k,v){this[k]=v}};this.className='';this._text='';this.events={};this.disabled=false;this.isConnected=false;this.classList={add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/),...names])].join(' ');},remove:(...names)=>{this.className=this.className.split(/\s+/).filter(x=>!names.includes(x)).join(' ');}};}
    get textContent(){return this._text+this.children.map(child=>child.textContent).join('');}set textContent(value){this._text=String(value);this.children.forEach(child=>{child.parentNode=null;child.isConnected=false;});this.children=[];}
    append(...nodes){for(const node of nodes){node.parentNode=this;node.isConnected=true;this.children.push(node);}}replaceChildren(...nodes){this.children.forEach(node=>{node.isConnected=false;node.parentNode=null;});this.children=[];this._text='';this.append(...nodes);}
    remove(){if(this.parentNode){this.parentNode.children=this.parentNode.children.filter(child=>child!==this);this.parentNode=null;}this.isConnected=false;}setAttribute(name,value){this.attributes[name]=String(value);}getAttribute(name){return this.attributes[name]??null;}removeAttribute(name){delete this.attributes[name];if(name==='id')delete this.id;}
    addEventListener(name,fn){(this.events[name]??=[]).push(fn);}focus(){document.activeElement=this;}querySelectorAll(selector){const list=descendants(this).filter(node=>selector.split(',').some(choice=>matches(node,choice)));return {length:list.length,[Symbol.iterator]:function*(){yield*list;}};}querySelector(selector){return [...this.querySelectorAll(selector)][0]||null;}
    click(){if(this.disabled)return;for(const fn of this.events.click||[])fn({stopPropagation(){},preventDefault(){}});}
  }
  const body=new Element('body');body.isConnected=true;const document={body,activeElement:body,createElement:tag=>new Element(tag),querySelector:selector=>body.querySelector(selector)};
  class ClientDate extends Date{static now(){return time;}}
  const context={document,console,Date:ClientDate,Promise,setTimeout,clearTimeout,setInterval:fn=>{intervals.set(++intervalIndex,fn);return intervalIndex;},clearInterval:id=>intervals.delete(id),confirm:()=>true,BoxInventory:{describeHat(){return null;},applyHat(){}},addEventListener(name,fn){listeners[name]=fn;},BoxAPI:{getProfile:()=>state,adopt:value=>{state=value;context.BoxCompanions.onProfile(value);},request:(url,opts={})=>{
    const row={url,opts};requests.push(row);const execute=()=>{try{let value;if(url==='/api/spirits')value=store.getSpirits(state.account);else if(url==='/api/spirits/egg')value=store.chooseStarterEgg(state.account,opts.body.id,opts.body.incubation);else if(url==='/api/spirits/action')value=store.spiritAction(state.account,opts.body,{sessionId:'fixture'});else throw Error('unexpected API');return Promise.resolve(value);}catch(error){return Promise.reject(error);}};
    if(opts.method&&deferWrites)return new Promise((resolve,reject)=>{row.resolve=()=>execute().then(resolve,reject);row.reject=reject;});return execute();}}};context.window=context;
  vm.runInNewContext(source,context);const api=context.BoxCompanions;api.init({profile:state,equipHat:id=>new Promise((resolve,reject)=>equipment.push({id,resolve,reject})),onError:e=>errors.push(e),stopMovement:()=>requests.push({stopped:true})});
  const get=s=>document.querySelector(s),label=text=>[...get('#companionLayer').querySelectorAll('button')].find(el=>el.getAttribute('aria-label')===text);
  return {api,context,get,label,listeners,requests,equipment,errors,store,db,intervals,get state(){return state;},get saved(){return requireProfile(state.account);},advance(ms){time+=ms;for(const fn of [...intervals.values()])fn();},defer(value=true){deferWrites=value;},adopt(value){state=value;api.onProfile(value);},async born(id='dropBaby'){const egg=store.chooseStarterEgg(state.account,id).egg;time+=5000;const result=store.spiritAction(state.account,{action:'hatch',eggId:egg.eggId});state=result.profile;api.onProfile(state);return result.hatched;}};
}
test('initial selection uses real egg time; mature preview waits for one server-approved takeback before warehouse',async()=>{
  const e=await setup();e.api.openSpirits();await settle();assert.equal(e.api.mode,'starter');assert.equal(e.label('确认选择精灵').disabled,true);assert.equal([...e.get('.starter-choices').querySelectorAll('button')].length,4);
  e.label('水精灵').click();e.defer();e.label('确认选择精灵').click();e.label('确认选择精灵').click();assert.equal(e.requests.filter(row=>row.url==='/api/spirits/egg').length,1);assert.equal(e.saved.inventory.spirits.length,0);e.requests.find(row=>row.url==='/api/spirits/egg').resolve();await settle();
  assert.equal(e.api.mode,'incubator');assert.equal([...e.get('.incubator-grid').querySelectorAll('button')].length,9);assert.equal(e.get('.incubator-remaining').textContent,'5秒');assert.equal(e.label('取回').disabled,true);assert.equal(e.saved.inventory.spirits.length,0);
  e.advance(5000);assert.ok(e.get('.incubator-ready-picture'));assert.equal(e.label('取回').disabled,false);assert.equal(e.saved.inventory.spirits.length,0);assert.equal(e.api.mode,'incubator');e.label('取回').click();e.label('取回').click();assert.equal(e.requests.filter(r=>r.opts?.body?.action==='hatch').length,1);assert.equal(e.api.mode,'incubator');e.requests.at(-1).resolve();await settle();
  assert.equal(e.api.mode,'storage');assert.ok(e.get('.storage-picture'));assert.equal(e.get('.bag-slots'),null);assert.equal(e.state.inventory.spirits.length,1);assert.equal(e.state.inventory.spirits[0].id,'dropBaby');assert.ok(e.state.inventory.spirits[0].instanceId);assert.equal(e.state.inventory.spirits[0].location,'bag');assert.equal(e.requests.filter(r=>['store','carry'].includes(r.opts?.body?.action)).length,0);
});
test('denied egg selection preserves inventory, restores controls and supports retry',async()=>{
  const e=await setup();e.api.openSpirits();await settle();e.label('木精灵').click();e.defer();e.label('确认选择精灵').click();e.requests.at(-1).reject(Error('服务器未批准领取'));await settle();assert.equal(e.saved.inventory.spirits.length,0);assert.equal(e.api.mode,'starter');assert.equal(e.label('确认选择精灵').disabled,false);assert.equal(e.get('.companion-status').textContent,'服务器未批准领取');e.defer(false);e.label('确认选择精灵').click();await settle();assert.equal(e.api.mode,'incubator');
});
test('five-slot bag uses carried instances independently of following and detail tabs contain server data',async()=>{
  const e=await setup(),row=await e.born();e.api.openSpirits(row.instanceId);await settle();e.label('精灵背包').click();assert.ok(e.get('.bag-slots'));assert.equal(e.state.spirit,null);assert.match(e.get('.bag-details').textContent,/身高：72/);assert.match(e.get('.bag-details').textContent,/体重：12/);e.label('属性').click();assert.match(e.get('.bag-details').textContent,/HP上限：120/);e.label('技能').click();assert.match(e.get('.bag-details').textContent,/水滴冲击/);assert.equal(e.label('道具').disabled,false);e.label('资质资料').click();assert.match(e.get('.bag-details').textContent,/LV1 → 2/);assert.match(e.get('.bag-details').textContent,/攻击14→17\+3/);e.label('跟随').click();await settle();assert.equal(e.state.spirit,'dropBaby');assert.equal(e.state.spiritInstance,row.instanceId);e.label('收回跟随').click();await settle();assert.equal(e.state.spirit,null);assert.equal(e.saved.inventory.spirits.length,1);
});
test('cultivation is playable, timed by server and grants real XP instead of a disabled placeholder',async()=>{
  const e=await setup(),row=await e.born();e.api.openGrowth(row.instanceId);await settle();const coins=e.state.coins;e.label('培养 10币').click();await settle();assert.equal(e.state.coins,coins-10);assert.equal(e.saved.inventory.spirits[0].xp,0);assert.equal(e.label('领取培养经验').disabled,true);e.advance(10000);await e.api.refresh();assert.equal(e.label('领取培养经验').disabled,false);e.label('领取培养经验').click();await settle();assert.equal(e.state.inventory.spirits[0].xp,20);assert.equal(e.label('培养 10币').disabled,false);
});
test('source bag action order, full recovery guard and empty slots do not create writes or player data',async()=>{
  const e=await setup(),row=await e.born();e.api.openSpirits(row.instanceId);await settle();e.label('精灵背包').click();
  assert.deepEqual([...e.get('#companionLayer').querySelectorAll('.bag-source-tool')].map(el=>el.getAttribute('aria-label')),['进化','恢复','寄养','跟随','首选']);
  assert.equal(e.label('进化').disabled,true);assert.equal(e.label('恢复').disabled,true);const before=e.requests.length,coins=e.state.coins;e.label('进化').click();e.label('恢复').click();e.label('道具').click();assert.equal(e.requests.length,before);assert.equal(e.state.coins,coins);
  const slots=[...e.get('.bag-slots').querySelectorAll('.bag-slot')];assert.equal(slots.length,5);assert.equal(slots[0].dataset.instance,row.instanceId);for(const slot of slots.slice(1)){assert.equal(slot.disabled,true);assert.equal(slot.textContent,'');assert.equal(slot.children.length,0);}assert.equal(e.get('.bag-spirit-name').textContent,'水滴宝宝');assert.ok(!e.get('.bag-spirit-name').textContent.includes('LV'));
});
test('source bag instance lock prevents action writes and unlocked evolution charges only after the real ACK',async()=>{
  const e=await setup({coins:1000,inventory:{spirits:[{id:'dropBaby',instanceId:'eligible-water',xp:400,evolution:0,location:'bag',hp:168,mp:104}],transports:[]}});e.api.openSpirits('eligible-water');await settle();e.label('精灵背包').click();assert.equal(e.label('进化').disabled,false);
  const started=e.store.spiritAction(e.state.account,{action:'startFight',instanceId:'eligible-water',mode:'tutorial'});e.adopt(started.profile);await e.api.refresh();for(const label of ['进化','恢复','寄养','跟随','首选'])assert.equal(e.label(label).disabled,true);const before=e.requests.length;for(const label of ['进化','恢复','寄养','跟随','首选'])e.label(label).click();assert.equal(e.requests.length,before);
  const ended=e.store.spiritAction(e.state.account,{action:'abandonFight',fightId:started.fight.fightId});e.adopt(ended.profile);await e.api.refresh();assert.equal(e.label('进化').disabled,false);e.defer();const rev=e.state.revision;
  e.label('进化').click();assert.equal(e.label('进化').disabled,true);
  assert.match(e.get('.evolution-preview').textContent,/水滴宝宝 · LV5.*水滴宝宝 · LV5/);
  assert.match(e.get('.evolution-stats').textContent,/生命168 → 201.*速度15 → 15/);
  assert.match(e.get('.evolution-cost').textContent,/1000 → 900/);assert.equal(e.requests.at(-1).url,'/api/spirits');
  e.label('再想想').click();assert.equal(e.state.coins,1000);assert.equal(e.label('进化').disabled,false);
  e.label('进化').click();e.label('确认进化').click();assert.equal(e.state.coins,1000);
  assert.deepEqual(JSON.parse(JSON.stringify(e.requests.at(-1).opts.body)),{action:'evolve',instanceId:'eligible-water',expectedRevision:rev});e.requests.at(-1).resolve();await settle();assert.equal(e.state.coins,900);assert.equal(e.state.inventory.spirits[0].evolution,1);assert.equal(e.label('进化').disabled,true);
  assert.match(e.get('.bag-spirit-picture').src,/tide\.svg$/);assert.match(e.get('.bag-details').textContent,/进化等级：已进化/);assert.match(e.get('.bag-details').textContent,/图鉴序号：未知/);assert.match(e.get('.bag-details').textContent,/爱好：喝水/);assert.match(e.get('.bag-details').textContent,/背景：梦想着有一天能变成一个大水球/);
});
test('source recovery fills the owned instance and charges five coins once; poor accounts cannot submit',async()=>{
  const initial={inventory:{spirits:[{id:'dropBaby',instanceId:'wounded-water',xp:0,evolution:0,location:'bag',hp:101,mp:66}],transports:[]}};
  const e=await setup({...initial,coins:20});e.api.openSpirits('wounded-water');await settle();e.label('精灵背包').click();assert.equal(e.label('恢复').disabled,false);e.label('恢复').click();
  assert.match(e.get('.spirit-decision').textContent,/花费 5 盒币.*\n余额 20 → 15/);
  e.label('再想想').click();assert.equal(e.state.coins,20);
  e.label('恢复').click();e.label('确定').click();await settle();assert.equal(e.state.coins,15);assert.equal(e.state.inventory.spirits[0].hp,120);assert.equal(e.state.inventory.spirits[0].mp,80);assert.equal(e.label('恢复').disabled,true);const writes=e.requests.length;e.label('恢复').click();assert.equal(e.requests.length,writes);
  const poor=await setup({...initial,coins:4});poor.api.openSpirits('wounded-water');await settle();poor.label('精灵背包').click();assert.equal(poor.label('恢复').disabled,true);const count=poor.requests.length;poor.label('恢复').click();assert.equal(poor.requests.length,count);assert.equal(poor.state.coins,4);
});
test('growth controls share recovery, funds and owned-instance fight locks with the bag',async()=>{
  const e=await setup({coins:1000,inventory:{spirits:[{id:'dropBaby',instanceId:'growth-water',xp:400,evolution:0,location:'bag',hp:168,mp:104}],transports:[]}});
  e.api.openGrowth('growth-water');await settle();assert.equal(e.label('恢复 5币').disabled,true);assert.equal(e.label('进化 100币').disabled,false);
  const fight=e.store.spiritAction(e.state.account,{action:'startFight',instanceId:'growth-water',mode:'tutorial'});e.adopt(fight.profile);await e.api.refresh();
  for(const name of ['培养 10币','恢复 5币','进化 100币'])assert.equal(e.label(name).disabled,true);const before=e.requests.length;for(const name of ['培养 10币','恢复 5币','进化 100币'])e.label(name).click();assert.equal(e.requests.length,before);assert.equal(e.state.coins,1000);
  const poor=await setup({coins:4,inventory:{spirits:[{id:'dropBaby',instanceId:'poor-growth',xp:400,evolution:0,location:'storage',hp:100,mp:60}],transports:[]}});poor.api.openGrowth('poor-growth');await settle();for(const name of ['培养 10币','恢复 5币','进化 100币'])assert.equal(poor.label(name).disabled,true);assert.equal(poor.state.coins,4);
});
test('warehouse refuses a sixth carried instance until a real store action frees a slot',async()=>{
  const spirits=Array.from({length:6},(_,i)=>({id:'dropBaby',instanceId:'capacity-'+i,xp:0,evolution:0,location:i<5?'bag':'storage',hp:120,mp:80}));const e=await setup({inventory:{spirits,transports:[]}});
  e.api.openSpirits('capacity-5');await settle();assert.equal(e.label('带走精灵').disabled,true);const before=e.requests.length;e.label('带走精灵').click();assert.equal(e.requests.length,before);
  e.api.openSpirits('capacity-0');await settle();e.label('收回精灵').click();await settle();assert.equal(e.state.inventory.spirits.filter(row=>row.location==='bag').length,4);
  e.api.openSpirits('capacity-5');await settle();assert.equal(e.label('带走精灵').disabled,false);e.label('带走精灵').click();await settle();assert.equal(e.state.inventory.spirits.filter(row=>row.location==='bag').length,5);assert.equal(e.state.inventory.spirits.find(row=>row.instanceId==='capacity-5').location,'bag');assert.equal(e.state.inventory.spirits.length,6);assert.equal(e.state.coins,3000);
});
test('released instance restore is free at 44 owned and disabled at the real 45-owned capacity',async()=>{
  const spirits=Array.from({length:45},(_,i)=>({id:'dropBaby',instanceId:'owned-'+i,xp:0,evolution:0,location:'storage',hp:120,mp:80}));const e=await setup({inventory:{spirits,transports:[]}});
  e.api.openSpirits('owned-0');await settle();e.label('放生精灵').click();e.label('确定').click();await settle();await settle();assert.equal(e.state.inventory.spirits.length,44);
  const bought=e.store.spiritAction(e.state.account,{action:'buyEgg',id:'seedBaby'});e.adopt(bought.profile);e.advance(5000);const hatched=e.store.spiritAction(e.state.account,{action:'hatch',eggId:bought.egg.eggId});e.adopt(hatched.profile);await e.api.refresh();assert.equal(e.state.inventory.spirits.length,45);
  e.label('放生箱').click();assert.equal(e.label('接回精灵').disabled,true);const before=e.requests.length;e.label('接回精灵').click();assert.equal(e.requests.length,before);
  e.api.openSpirits('owned-1');await settle();e.label('放生精灵').click();e.label('确定').click();await settle();await settle();e.label('放生箱').click();assert.equal(e.label('接回精灵').disabled,false);const coins=e.state.coins;e.label('接回精灵').click();await settle();assert.equal(e.state.inventory.spirits.length,45);assert.equal(e.state.inventory.spirits.find(row=>row.instanceId==='owned-0').location,'storage');assert.equal(e.state.coins,coins);
});
test('battle shows both HP/MP, sends only move/expected turn and adopts server rewards',async()=>{
  const e=await setup(),row=await e.born();e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();assert.equal(e.api.mode,'fight');assert.equal([...e.get('#companionLayer').querySelectorAll('.fight-meter')].length,4);const before=e.state.inventory.spirits[0].mp;e.label('技能').click();assert.equal(e.state.inventory.spirits[0].mp,before);e.label('使用水滴冲击').click();await settle();assert.equal(e.state.inventory.spirits[0].mp,before-12);assert.ok(e.get('.fight-float'));const request=e.requests.filter(row=>row.url==='/api/spirits/action').at(-1);assert.deepEqual(Object.keys(request.opts.body).sort(),['action','expectedTurn','fightId','move']);while(e.api.state.fight.status==='active'){e.label('普攻').click();await settle();}assert.match(e.get('.fight-result').textContent,/获得 20 经验 · 0 盒币/);assert.equal(e.state.inventory.spirits[0].xp,20);assert.ok(e.api.state.tutorial.battle);e.label('返回精灵背包').click();assert.equal(e.api.mode,'storage');
});
test('pending fight freezes duplicate input; failure leaves HP intact and allows retry',async()=>{
  const e=await setup(),row=await e.born();e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();const before=JSON.stringify(e.api.state.fight);e.defer();e.label('普攻').click();e.label('普攻').click();const req=e.requests.at(-1);assert.equal(e.requests.filter(r=>r.opts?.body?.action==='fightTurn').length,1);assert.equal(e.label('普攻').disabled,true);req.reject(Error('回合未批准'));await settle();assert.equal(JSON.stringify(e.api.state.fight),before);assert.equal(e.label('普攻').disabled,false);assert.equal(e.get('.companion-status').textContent,'回合未批准');
});
test('closed or scene-changed late actions adopt truth without reopening UI or retaining timers',async()=>{
  const e=await setup(),row=await e.born();e.api.openGrowth(row.instanceId);await settle();e.defer();e.label('培养 10币').click();const req=e.requests.at(-1);e.api.sceneChanged();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);req.resolve();await settle();assert.equal(e.api.visible,false);assert.equal(e.saved.coins,2990);assert.equal(e.saved.inventory.spirits[0].xp,0);
});
test('release is individual and reversible without allowing another starter claim',async()=>{
  const e=await setup(),row=await e.born();e.api.openSpirits(row.instanceId);await settle();e.label('精灵仓库').click();e.label('放生精灵').click();e.label('确定').click();await settle();await settle();assert.equal(e.saved.inventory.spirits.length,0);e.label('放生箱').click();assert.equal(e.get('.storage-count').textContent,'放生箱中共有1只精灵');e.label('接回精灵').click();await settle();assert.equal(e.state.inventory.spirits[0].instanceId,row.instanceId);assert.equal(e.state.inventory.spirits[0].location,'storage');assert.equal(e.api.state.canChooseStarter,false);
});
test('guide has three viewing cards and five empty slots; real completion remains a server acknowledgement',async()=>{
  const e=await setup();await e.born();e.api.openGuide();await settle();assert.equal([...e.get('.guide-cards').querySelectorAll('.guide-card')].length,8);assert.equal([...e.get('.guide-cards').querySelectorAll('button')].length,3);assert.equal([...e.get('.guide-cards').querySelectorAll('.guide-card-empty')].length,5);assert.equal(e.get('.guide-intro').textContent,'请选择一个想要观看的教学动画');assert.match(e.get('.guide-cards').textContent,/精灵孵化已完成/);assert.match(e.get('.guide-cards').textContent,/精灵战斗未完成/);
  openDemoBag(e);assert.equal(e.api.mode,'tutorial');assert.match(e.get('.bag-details').textContent,/升级所需经验：10000/);e.label('跳过教学').click();assert.equal(e.api.state.tutorial.bag,false);e.api.openSpirits();await settle();e.label('精灵背包').click();const before=e.state.coins;e.label('了解背包').click();await settle();assert.equal(e.api.state.tutorial.bag,true);assert.equal(e.state.coins,before);e.api.openGuide();assert.match(e.get('.guide-cards').textContent,/精灵背包已完成/);
});
test('account switch ignores old responses and cannot import another inventory',async()=>{
  const e=await setup(),row=await e.born();e.api.openGrowth(row.instanceId);await settle();e.defer();e.label('培养 10币').click();const req=e.requests.at(-1);e.adopt({account:'1000002',revision:0,coins:123,inventory:{spirits:[],transports:[]},spirit:null});req.reject(Error('old account'));await settle();assert.equal(e.api.visible,false);assert.equal(e.state.account,'1000002');assert.equal(e.state.coins,123);assert.equal(e.api.state,null);
});
test('garage equipment, ownership and denied requests retain existing behavior',async()=>{
  const e=await setup({coins:1287,inventory:{spirits:[],transports:[['teacup','飞翔的茶杯']]},outfit:{hat:'n95'}});e.api.openGarage();assert.equal(e.get('.garage-title').textContent,'飞翔的茶杯');assert.equal(e.get('.garage-coins').textContent,'1287');assert.equal(e.get('.garage-owned').textContent,'1');e.label('上车').click();e.label('上车').click();assert.equal(e.equipment.length,1);assert.equal(e.state.outfit.hat,'n95');e.equipment[0].reject(Error('装备尚未批准'));await settle();assert.equal(e.state.outfit.hat,'n95');assert.equal(e.label('上车').disabled,false);e.label('上车').click();e.adopt({...e.state,outfit:{hat:'teacup'}});e.equipment[1].resolve();await settle();assert.equal(e.label('上车').disabled,true);e.label('下车').click();assert.equal(e.equipment[2].id,'default');
});
test('empty garage still grants no car and closing does not change scene',async()=>{
  const e=await setup();e.api.openGarage();assert.match(e.get('.garage-empty').textContent,/还没有交通工具/);assert.equal(e.label('上车').disabled,true);assert.equal(e.label('小车充电').disabled,true);e.api.close();assert.equal(e.api.visible,false);assert.equal(e.saved.inventory.transports.length,0);assert.equal(e.requests.length,0);
});
test('optional unknown fields stay unknown; keyboard/focus isolated and close clears timers',async()=>{
  const e=await setup({inventory:{spirits:[{id:'dropBaby'}],transports:[]}});e.api.openSpirits();assert.equal(e.get('.storage-stars').getAttribute('aria-label'),'星级：—');assert.equal(e.get('.storage-catalogue-value').textContent,'—');assert.equal(e.get('.storage-temperament-value').textContent,'—');let stopped=false,prevented=false;const layer=e.get('#companionLayer');layer.events.keydown[0]({key:'ArrowLeft',stopPropagation(){stopped=true;},preventDefault(){prevented=true;}});assert.ok(stopped);assert.equal(prevented,false);layer.events.keydown[0]({key:'Escape',stopPropagation(){},preventDefault(){}});await settle();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);
});
test('hatching lesson restores each highlighted checkpoint without eggs, wallet, mission or instance writes',async()=>{
  const e=await setup();e.api.openGuide();await settle();const before=JSON.stringify(e.saved),step=()=>e.get('.companion-panel').dataset.step;e.label('精灵孵化').click();assert.equal(step(),'hatch-intro');assert.match(e.get('.tutorial-dialogue-text').textContent,/首先打开孵化箱/);
  e.label('继续教学').click();assert.equal(step(),'basket');assert.equal(e.get('.tutorial-tip').textContent,'点这里打开孵化箱');e.label('打开教学孵化箱').click();assert.equal(step(),'egg');assert.equal([...e.get('.incubator-grid').querySelectorAll('.incubator-slot')].length,9);e.label('选择教学木蛋').click();assert.equal(step(),'countdown');assert.equal(e.intervals.size,1);e.advance(2000);assert.equal(e.get('.tutorial-countdown').textContent,'1秒');e.advance(1000);assert.equal(step(),'takeback');assert.ok(e.get('.incubator-ready-picture'));assert.equal(e.intervals.size,0);
  e.label('教学取回').click();assert.equal(step(),'plate');e.label('打开教学精灵仓库').click();assert.equal(step(),'carry-intro');assert.match(e.get('.tutorial-dialogue-text').textContent,/带走/);e.label('继续教学').click();assert.equal(step(),'carry');e.label('教学带走').click();assert.equal(step(),'bag-button');e.label('打开教学精灵背包').click();assert.equal(step(),'hatch-end');e.label('继续教学').click();assert.equal(e.api.mode,'guide');assert.match(e.get('.guide-cards').textContent,/精灵孵化已完成/);
  assert.equal(JSON.stringify(e.saved),before);assert.equal(e.requests.filter(r=>r.opts?.method).length,0);assert.equal(e.api.state.tutorial.hatch,false);assert.equal(e.api.state.tutorial.bag,false);assert.equal(e.saved.inventory.spirits.length,0);
});
function openDemoBag(e){
  e.label('精灵背包').click();e.label('继续教学').click();e.label('打开教学精灵背包').click();
}
function demoToolTour(e){
  assert.equal(e.get('.bag-details').querySelectorAll('.spirit-skill-face').length,4);
  assert.match(e.get('.bag-details').textContent,/种子飞弹威力：30消耗：3 MP/);
  assert.match(e.get('.tutorial-slate').textContent,/500盒币/);
  e.label('教学道具').click();
  assert.equal(e.get('.spirit-medicine-grid').children.length,10);
  assert.equal(e.label('柠檬味胶囊').textContent,'01');
  assert.equal(e.label('草莓味胶囊').disabled,true);
  for(const label of ['首选','恢复','寄养','跟随']){
    e.label('继续教学').click();
    assert.ok(e.get('.tutorial-slate').textContent.includes(label));
    assert.equal(e.get('.tutorial-highlight').textContent.includes(label),true);
  }
  e.label('继续教学').click();
}
test('bag lesson samples never replace real low-level player data and finishing is only a viewed stamp outside the nursery',async()=>{
  const e=await setup(),owned=await e.born();e.api.openGuide();await settle();const before=JSON.stringify(e.saved),writes=e.requests.filter(r=>r.opts?.method).length;openDemoBag(e);assert.equal(e.get('.companion-panel').dataset.demo,'true');assert.match(e.get('.bag-details').textContent,/等级：20/);assert.match(e.get('.bag-details').textContent,/升级所需经验：10000/);assert.equal(e.state.inventory.spirits[0].level,1);assert.equal(e.state.inventory.spirits[0].instanceId,owned.instanceId);
  e.label('教学属性').click();assert.match(e.get('.bag-details').textContent,/攻击：100–120/);e.label('教学技能').click();demoToolTour(e);assert.equal(e.get('.companion-panel').dataset.step,'bag-end');e.label('继续教学').click();assert.equal(e.api.mode,'guide');assert.match(e.get('.guide-cards').textContent,/精灵背包已完成/);assert.equal(e.api.state.tutorial.bag,false);assert.equal(JSON.stringify(e.saved),before);assert.equal(e.requests.filter(r=>r.opts?.method).length,writes);
});
test('battle guide is a replay of visible example states, not a submitted win or a real turn',async()=>{
  const e=await setup();await e.born();e.api.openGuide();await settle();const before=JSON.stringify(e.saved);e.label('精灵战斗').click();e.label('继续教学').click();e.label('选择教学战斗目标').click();assert.equal([...e.get('#companionLayer').querySelectorAll('.fight-meter')].length,4);assert.match(e.get('.fight-card-player').textContent,/10\/10/);e.label('教学普攻').click();
  assert.equal(e.get('.companion-panel').dataset.move,'dash');
  assert.match(e.get('.fight-card-enemy').textContent,/10\/10/);
  e.advance(480);assert.equal(e.get('.fight-float-enemy').textContent,'−1');
  assert.match(e.get('.fight-card-player').textContent,/10\/10/);
  assert.match(e.get('.fight-card-enemy').textContent,/9\/10/);
  e.advance(720);assert.match(e.get('.fight-card-player').textContent,/9\/10/);assert.match(e.get('.fight-card-enemy').textContent,/9\/10/);
  e.label('教学道具').click();assert.equal(e.get('.spirit-medicine-grid').children.length,6);
  const med=e.label('教学柠檬味胶囊');med.click();assert.equal(e.get('.fight-float').textContent,'+20');
  assert.match(e.get('.fight-card-player').textContent,/10\/10/);
  e.advance(999);assert.equal(e.get('.fight-float').textContent,'+20');
  e.advance(1);assert.equal(e.get('.companion-panel').dataset.move,'retaliate');
  e.advance(480);assert.equal(e.get('.fight-float').textContent,'−1');
  assert.match(e.get('.fight-card-player').textContent,/9\/10/);
  e.advance(800);e.label('教学种子飞弹').click();e.advance(750);
  assert.equal(e.get('.fight-float').textContent,'−4');
  assert.match(e.get('.fight-card-enemy').textContent,/5\/10/);
  assert.match(e.get('.fight-card-player').textContent,/7\/10/);
  e.advance(900);assert.equal(e.intervals.size,0);
  e.label('继续教学').click();assert.equal(e.api.mode,'guide');assert.equal(e.api.state.fight,null);assert.equal(e.api.state.tutorial.battle,false);assert.equal(JSON.stringify(e.saved),before);assert.equal(e.requests.filter(r=>r.opts?.method).length,0);
});
test('skip, replacement, Escape and scene changes cancel tutorial timers and stale controls',async()=>{
  const e=await setup();e.api.openGuide();await settle();e.label('精灵孵化').click();e.label('继续教学').click();e.label('打开教学孵化箱').click();const oldEgg=e.label('选择教学木蛋');oldEgg.click();const lateTick=[...e.intervals.values()][0];assert.equal(e.intervals.size,1);e.label('跳过教学').click();assert.equal(e.intervals.size,0);assert.match(e.get('.guide-cards').textContent,/精灵孵化未完成/);
  e.label('精灵背包').click();const step=e.get('.companion-panel').dataset.step;oldEgg.click();lateTick();assert.equal(e.get('.companion-panel').dataset.step,step);const layer=e.get('#companionLayer');layer.events.keydown[0]({key:'Tab',shiftKey:false,stopPropagation(){},preventDefault(){}});assert.equal(e.context.document.activeElement,e.label('跳过教学'));layer.events.keydown[0]({key:'Escape',stopPropagation(){},preventDefault(){}});assert.equal(e.api.visible,false);lateTick();assert.equal(e.api.visible,false);
  e.api.openGuide(false);e.label('精灵孵化').click();e.label('继续教学').click();e.label('打开教学孵化箱').click();e.label('选择教学木蛋').click();assert.equal(e.intervals.size,1);e.api.sceneChanged();assert.equal(e.intervals.size,0);assert.equal(e.api.visible,false);assert.equal(e.saved.inventory.spirits.length,0);
});
test('denied takeback retains a mature preview; late approval after close adopts inventory without reopening',async()=>{
  const e=await setup();e.api.openSpirits();await settle();e.label('水精灵').click();e.label('确认选择精灵').click();await settle();e.advance(5000);e.defer();e.label('取回').click();const first=e.requests.at(-1);first.reject(Error('取回未批准'));await settle();assert.equal(e.api.mode,'incubator');assert.ok(e.get('.incubator-ready-picture'));assert.equal(e.saved.inventory.spirits.length,0);assert.equal(e.label('取回').disabled,false);assert.match(e.get('.companion-status').textContent,/取回未批准/);
  e.label('取回').click();const late=e.requests.at(-1);e.api.sceneChanged();late.resolve();await settle();assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);assert.equal(e.saved.inventory.spirits.length,1);
});
test('switching accounts clears local watched stamps and active demonstration timers',async()=>{
  const e=await setup();e.api.openGuide();await settle();openDemoBag(e);e.label('教学属性').click();e.label('教学技能').click();demoToolTour(e);e.label('继续教学').click();assert.match(e.get('.guide-cards').textContent,/精灵背包已完成/);
  e.label('精灵孵化').click();e.label('继续教学').click();e.label('打开教学孵化箱').click();e.label('选择教学木蛋').click();const late=[...e.intervals.values()][0];e.adopt({account:'1000002',revision:0,coins:123,inventory:{spirits:[],transports:[]},spirit:null});assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);e.api.openGuide(false);late();assert.equal(e.api.mode,'guide');assert.match(e.get('.guide-cards').textContent,/精灵背包未完成/);assert.equal(e.state.coins,123);assert.equal(e.state.inventory.spirits.length,0);
});
test('instant hatch charges once then keeps the returned creature preview until UI takeback acknowledgement',async()=>{
  const e=await setup();e.api.openSpirits();await settle();e.label('木精灵').click();e.label('确认选择精灵').click();await settle();e.defer();e.label('瞬间孵化 10币').click();e.label('瞬间孵化 10币').click();const req=e.requests.at(-1);assert.equal(e.requests.filter(r=>r.opts?.body?.action==='instantHatch').length,1);req.resolve();await settle();assert.equal(e.api.mode,'incubator');assert.ok(e.get('.incubator-ready-picture'));assert.equal(e.saved.inventory.spirits.length,1);assert.equal(e.saved.coins,2990);const count=e.requests.filter(r=>r.opts?.method).length;e.label('取回').click();assert.equal(e.api.mode,'storage');assert.equal(e.requests.filter(r=>r.opts?.method).length,count);assert.equal(e.saved.coins,2990);
});
test('taking one ready egg opens its actual warehouse entry even while other queued eggs remain',async()=>{
  const e=await setup();e.store.chooseStarterEgg(e.state.account,'dropBaby');e.store.spiritAction(e.state.account,{action:'buyEgg',id:'seedBaby'});e.advance(5000);e.api.openIncubator();await settle();e.label('取回').click();await settle();assert.equal(e.api.mode,'storage');assert.equal(e.api.state.eggs.length,1);assert.equal(e.saved.inventory.spirits.length,1);assert.equal(e.get('.storage-name').textContent,'水滴宝宝');assert.equal(e.requests.filter(r=>r.opts?.body?.action==='hatch').length,1);
});
test('new clean shells contain no sample values, screenshot pixels or embedded text',()=>{
  for(const name of ['spirit-bag-shell-v1.svg','spirit-incubator-shell-v1.svg']){const svg=fs.readFileSync(path.join(__dirname,'../public/legacy/UI/companions',name),'utf8');assert.ok(svg.includes('<svg'));assert.ok(!svg.includes('<image'));assert.ok(!svg.includes('<text'));assert.ok(!/LV20|130\/130|优酷|KK/.test(svg));}assert.ok(!source.includes('培养暂未开放'));assert.ok(!source.includes('localStorage'));assert.ok(!source.includes('won:true'));
});

function nursery(e){
  const {document}=e.context,map=document.createElement('div');map.id='mapContainer';document.body.append(map);
  e.context.BoxScenes={current:'spiritRoom'};
  e.listeners['box:scenechanged']({detail:{id:'spiritRoom'}});
}
test('E1 owner onboarding, manual tray, cancel and confirm, discovery, bag and follow',async()=>{
  const e=await setup({scene:'spiritRoom',server:1});nursery(e);await settle();
  assert.equal(e.api.mode,'welcome');assert.equal(e.requests.some(r=>r.opts?.method==='POST'),false);
  e.label('听长老介绍精灵').click();
  for(const element of '木火水雷'){
    assert.ok(e.get('.starter-lesson').textContent.includes(element+'系精灵'));
    assert.equal(e.label('水精灵').disabled,true);
    e.label('下一种精灵').click();
  }
  e.label('水精灵').click();e.label('确认选择精灵').click();await settle();
  assert.equal(e.api.mode,'welcome');e.label('查看精灵攻略').click();await settle();
  assert.equal(e.api.mode,'guide');e.advance(90000);
  e.label('关闭').click();e.get('.spirit-room-basket').click();await settle();
  assert.equal(e.label('孵化').disabled,true);assert.equal(e.get('.incubator-preview'),null);
  e.label('选择水滴宝宝的蛋').click();e.label('孵化').click();
  const stale=e.label('确定');e.label('再想想').click();stale.click();await settle();
  assert.equal(e.api.state.eggs[0].startedAt,null);assert.equal(e.state.inventory.spirits.length,0);
  e.label('孵化').click();e.label('确定').click();await settle();
  assert.equal(e.get('.incubator-remaining').textContent,'5秒');assert.equal(e.label('选择水滴宝宝的蛋'),undefined);
  e.label('瞬间孵化 10币').click();e.label('再想想').click();e.advance(5000);
  assert.equal(e.state.inventory.spirits.length,0);e.label('取回').click();await settle();
  assert.equal(e.state.coins,3000);assert.equal(e.state.inventory.spirits[0].location,'storage');
  assert.match(e.get('.spirit-decision').textContent,/取回成功/);
  e.label('知道了').click();e.label('去图鉴').click();await settle();
  assert.equal(e.get('.album-progress').textContent,'已发现 1 / 13');assert.match(e.get('.album-detail').textContent,/水滴宝宝/);
  e.label('关闭').click();e.api.openSpirits();await settle();
  assert.ok(e.get('.bag-empty'));e.label('精灵仓库').click();
  e.label('放生精灵').click();e.label('再想想').click();assert.equal(e.saved.inventory.spirits.length,1);
  e.label('带走精灵').click();await settle();
  e.label('知道了').click();assert.ok(e.get('.bag-details'));e.label('跟随').click();await settle();
  assert.equal(e.saved.spirit,'dropBaby');assert.equal(e.saved.inventory.spirits.length,1);
  e.label('精灵仓库').click();assert.equal(e.get('.storage-count').textContent,'仓库中共有0只精灵');
  assert.equal(e.get('.storage-page').textContent,'0/0');assert.equal(e.label('带走精灵'),undefined);
  e.label('精灵背包').click();e.label('寄养').click();await settle();e.label('精灵仓库').click();
  assert.equal(e.get('.storage-count').textContent,'仓库中共有1只精灵');assert.equal(e.saved.spirit,null);
  e.api.sceneChanged();assert.equal(e.get('#spiritRoomTools'),null);
});
test('a guest, stale room read or closed dialog cannot auto-select or start an egg',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000002'});nursery(e);await settle();
  assert.equal(e.api.visible,false);assert.equal(e.get('#spiritRoomTools'),null);
  const me=await setup({scene:'spiritRoom',server:1});let resume;
  me.context.BoxOnline={room:{owner:me.state.account,scene:'spiritRoom',server:1},ready:true,ensureSceneProfile:()=>new Promise(resolve=>{resume=resolve;})};
  nursery(me);await settle();me.api.sceneChanged();resume();await settle();
  assert.equal(me.api.visible,false);assert.equal(me.requests.some(r=>r.url==='/api/spirits'),false);
});

test('E1 bag: ten slots, full HP never wastes a capsule, cancel is free and confirm spends once',async()=>{
 const e=await setup(),row=await e.born();
 e.api.openMedicines('berry');await settle();
 const grid=e.get('.spirit-medicine-grid');
 assert.equal(grid.children.length,10);
 assert.equal(e.label('草莓味胶囊').dataset.focus,'true');
 assert.equal(e.label('草莓味胶囊').textContent,'01');
 assert.equal(e.label('柠檬味胶囊').disabled,true);
 e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();
 e.label('普攻').click();await settle();e.label('离开战斗').click();await settle();
 e.label('道具').click();
 const before=e.requests.length,coins=e.state.coins;
 e.label('柠檬味胶囊').click();assert.match(e.get('.spirit-decision').textContent,/HP \+20/);
 e.label('再想想').click();assert.equal(e.requests.length,before);
 e.label('柠檬味胶囊').click();e.defer();const choice=e.label('使用');choice.click();choice.click();
 assert.equal(e.requests.length,before+1);
 const pending=e.requests.at(-1);
 assert.deepEqual(Object.keys(pending.opts.body).sort(),['action','expectedRevision','instanceId','medicineId']);
 assert.equal(pending.opts.body.medicineId,'lemon');
 await pending.resolve();await settle();
 assert.equal(e.saved.coins,coins);
 assert.equal(e.saved.inventory.spirits[0].hp,e.saved.inventory.spirits[0].stats.maxHp);
 assert.equal(e.label('柠檬味胶囊'),undefined);
 assert.match(e.get('.spirit-medicine-note').textContent,/已使用柠檬味胶囊/);
 e.api.onProfile(e.saved);
 assert.match(e.get('.spirit-medicine-note').textContent,/已使用柠檬味胶囊/);
 e.api.onProfile({...e.saved,revision:e.saved.revision+1});
 assert.doesNotMatch(e.get('.spirit-medicine-note').textContent,/已使用/);
});
test('combat tray: no writes on open/close; a capsule submits one guarded move, with counterattack',async()=>{
 const e=await setup(),row=await e.born();e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();
 const before=e.requests.length;
 e.label('道具').click();assert.equal(e.get('.spirit-medicine-grid').children.length,6);
 assert.equal(e.label('草莓味胶囊').disabled,true);
 e.label('收起道具').click();assert.equal(e.requests.length,before);
 e.label('普攻').click();await settle();
 e.label('道具').click();e.defer();const med=e.label('草莓味胶囊');med.click();med.click();
 const pending=e.requests.at(-1);
 assert.equal(pending.opts.body.move,'medicine');assert.equal(pending.opts.body.expectedTurn,1);
 await pending.resolve();await settle();
 assert.equal(e.api.state.fight.turn,2);assert.match(e.get('.fight-log').textContent,/恢复.+生命我方 受到/);
 assert.ok(!e.get('.fight-medicines'));
 e.label('道具').click();assert.equal(e.label('草莓味胶囊'),undefined);
});

test('own-room course stamps follow lesson receipts, not an actual hatch or a demonstration outside',async()=>{
 const e=await setup({scene:'spiritRoom',server:1});await e.born();
 let settled=false;
 e.context.BoxSpiritLearning={read:async()=>({profile:e.state}),paid:id=>id==='bag'&&settled,
   unpaid:id=>id==='bag'&&!settled,collect:id=>{if(id==='bag')settled=true;}};
 nursery(e);await settle();e.api.openGuide();await settle();
 const cards=()=>e.get('.guide-cards').textContent;
 assert.match(cards(),/精灵孵化未完成精灵背包待领取/);
 e.label('领取精灵背包奖励').click();e.api.openGuide();await settle();
 assert.match(cards(),/精灵背包已完成/);assert.ok(!e.label('领取精灵背包奖励'));
});

test('teaching substeps do not add ledger steps or spend real stock; an old medicine animation cannot advance another course',async()=>{
 const e=await setup({scene:'spiritRoom',server:1});await e.born();nursery(e);await settle();
 const steps=[];
 e.context.BoxSpiritLearning={begin:()=>{},step:(lesson,index)=>steps.push([lesson,index])};
 e.api.openGuide(false);openDemoBag(e);
 e.label('教学属性').click();e.label('教学技能').click();demoToolTour(e);e.label('继续教学').click();
 assert.deepEqual(steps,[1,2,3,4,5].map(n=>['bag',n]));
 e.label('精灵战斗').click();e.label('继续教学').click();e.label('选择教学战斗目标').click();
 e.label('教学普攻').click();e.advance(480);e.advance(720);e.label('教学道具').click();e.label('教学柠檬味胶囊').click();
 const late=[...e.intervals.values()][0];e.label('跳过教学').click();assert.equal(e.intervals.size,0);
 e.label('精灵背包').click();e.advance(5000);late();
 assert.equal(e.get('.companion-panel').dataset.step,'bag-info');
 assert.deepEqual(steps.slice(5),[1,2,3].map(n=>['battle',n]));
 assert.deepEqual(e.store.getSpirits(e.state.account).spirits.medicines.map(r=>r.count),[1,1]);
 assert.equal(e.requests.filter(r=>r.opts?.body?.action==='fightTurn').length,0);
});

test('bag first pick survives reopen, preselects but does not start a trial, never overrides a manual choice',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,spirit:'dropBaby',spiritInstance:'w',inventory:{spirits:[
    {id:'dropBaby',instanceId:'w',location:'bag'},{id:'seedBaby',instanceId:'s',location:'bag'}
  ]}});
  e.context.BoxScenes={current:'spiritRoom'};
  e.api.openSpirits('s');await settle();e.label('首选').click();await settle();
  assert.equal(e.api.state.preferred,'s');assert.equal(e.saved.spiritInstance,'w');
  assert.equal(e.label('取消首选').getAttribute('aria-pressed'),'true');
  assert.equal(e.get('.spirit-first-marker').parentNode.dataset.instance,'s');
  e.api.close();await e.api.openTrial();await settle();
  const slots=()=>[...e.get('.storage-grid').querySelectorAll('.storage-slot')];
  assert.equal(slots()[1].getAttribute('aria-pressed'),'true');
  assert.equal(e.api.state.fight,null);assert.equal(e.label('开始精灵试炼').disabled,false);
  slots()[0].click();await e.api.refresh();
  assert.equal(slots()[0].getAttribute('aria-pressed'),'true');
  assert.equal(slots()[1].getAttribute('aria-pressed'),'false');
  e.label('开始精灵试炼').click();await settle();
  assert.equal(e.api.state.fight.instanceId,'w');assert.equal(e.api.state.preferred,'s');
  assert.equal(e.requests.filter(x=>x.opts?.method).length,2);
  e.api.close();await e.api.openTrial();
  assert.match(e.get('.storage-empty-bag').textContent,/未完成的战斗/);
  assert.match(e.get('.storage-info-note').textContent,/完成当前战斗/);
  e.label('继续已有试炼').click();await settle();assert.equal(e.api.state.fight.instanceId,'w');
  e.label('离开战斗').click();await settle();
  assert.equal(e.get('.bag-spirit-name').textContent,'水滴宝宝');
  assert.equal(e.api.state.preferred,'s');
  e.db.close();
});
test('unavailable first spirit remains marked but is never automatically selected or sent into combat',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[
    {id:'dropBaby',instanceId:'tired',location:'bag',hp:0}
  ]}});
  await e.api.refresh();
  e.adopt(e.store.spiritAction(e.state.account,{action:'prefer',instanceId:'tired',preferred:true,expectedRevision:e.state.revision}).profile);
  await e.api.openTrial();
  assert.equal(e.label('开始精灵试炼'),undefined);assert.match(e.get('.storage-info-note').textContent,/暂不能出战/);
  assert.equal(e.api.state.fight,null);assert.equal(e.requests.filter(x=>x.opts?.method).length,0);
  e.db.close();
});

test('a failed cold bag read is retryable and does not turn the followed instance into the target',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,spirit:'dropBaby',spiritInstance:'w',inventory:{spirits:[
    {id:'dropBaby',instanceId:'w',location:'bag'},{id:'seedBaby',instanceId:'s',location:'bag'}
  ]}});
  e.context.BoxScenes={current:'spiritRoom'};
  const api=e.context.BoxAPI,request=api.request;
  api.request=()=>Promise.reject(Error('重试背包'));
  e.api.openSpirits('s');await settle();
  assert.equal(e.label('首选'),undefined);
  api.request=request;e.label('重新读取背包').click();await settle();
  assert.equal(e.get('.bag-spirit-name').textContent,'种子娃娃');
  assert.equal(e.api.state.preferred,null);assert.equal(e.saved.spiritInstance,'w');
  assert.equal(e.requests.filter(x=>x.opts?.method).length,0);
  e.db.close();
});

test('the four skill cards include a reversible in-game preview; the chosen strike is used by the next real fight',async()=>{
  const e=await setup({coins:999}),row=await e.born('seedBaby');
  e.api.openSpirits(row.instanceId);await settle();e.label('精灵背包').click();e.label('技能').click();
  const cards=()=>[...e.get('.bag-details').querySelectorAll('.spirit-skill-face')];
  assert.equal(cards().length,4);assert.match(cards()[0].textContent,/叶片飞舞威力：65消耗：12 MP/);
  assert.match(cards()[1].textContent,/生命恢复/);
  e.label('更换技能').click();assert.match(e.get('.skill-compare').textContent,/叶片飞舞.*种子飞弹/);
  assert.match(e.get('.spirit-decision').textContent,/更换技能？\n本次消耗 500 盒币/);
  e.label('再想想').click();assert.equal(e.saved.coins,999);
  e.label('更换技能').click();const yes=e.label('确定更换');yes.click();yes.click();await settle();
  assert.equal(e.saved.coins,499);assert.equal(e.requests.filter(x=>x.opts?.body?.action==='changeSkill').length,1);
  assert.equal(e.label('更换技能').disabled,true);assert.match(e.label('更换技能').textContent,/余额不足/);
  assert.match(cards()[0].textContent,/种子飞弹威力：30消耗：3 MP/);await e.api.refresh();
  assert.match(cards()[0].textContent,/种子飞弹/);
  e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();
  assert.equal(e.api.state.fight.player.skills[0].name,'种子飞弹');
  const before=e.api.state.fight.player.mp;
  e.label('使用种子飞弹').click();await settle();
  assert.equal(e.api.state.fight.player.mp,before-3);
  e.db.close();
});
test('an intervening account revision invalidates the skill change confirmation without spending',async()=>{
  const e=await setup(),row=await e.born('dropBaby');
  e.api.openSpirits(row.instanceId);await settle();e.label('精灵背包').click();e.label('技能').click();
  e.label('更换技能').click();
  e.adopt(e.store.spiritAction(e.state.account,{action:'follow',instanceId:row.instanceId}).profile);
  e.label('确定更换').click();await settle();
  assert.equal(e.saved.coins,3000);assert.equal(e.api.state.quickSpirits.length,0);
  assert.equal(e.requests.filter(x=>x.opts?.body?.action==='changeSkill').length,0);e.db.close();
});

test('solo skill tray and six item slots swap without auto-play; only confirmations animate, including the opposing strike',async()=>{
  const e=await setup(),row=await e.born('seedBaby');
  e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();
  assert.ok(e.get('.spirit-faceoff'));
  assert.equal(e.get('.solo-tray').querySelectorAll('.solo-ability').length,2);
  assert.equal(e.get('.fight-card-enemy').querySelectorAll('.solo-avatar').length,1);
  const before=e.requests.length,old=e.label('使用叶片飞舞');
  e.label('道具').click();assert.ok(e.get('.fight-medicines'));assert.ok(!e.get('.solo-tray'));
  e.label('技能').click();assert.ok(e.get('.solo-tray'));assert.equal(e.requests.length,before);
  e.defer();const attack=e.label('使用叶片飞舞');
  attack.click();attack.click();old.click();
  assert.equal(e.requests.length,before+1);assert.equal(e.get('.companion-panel').dataset.move,'');
  const post=e.requests.at(-1);
  await post.resolve();await settle();
  assert.equal(e.get('.companion-panel').dataset.move,'element');
  assert.equal(e.get('.companion-panel').dataset.counter,'true');
  assert.ok(e.get('.solo-projectile'));assert.equal(e.api.state.fight.turn,1);
  const projectile=e.get('.solo-projectile'),player=e.get('.fight-actor-player');
  e.adopt(e.saved);await e.api.refresh();
  assert.equal(e.get('.solo-projectile'),projectile);
  assert.equal(e.get('.fight-actor-player'),player);
  e.label('道具').click();assert.equal(e.get('.solo-projectile'),projectile);
  e.label('技能').click();e.defer(false);e.label('恢复').click();await settle();
  assert.equal(e.api.state.fight.turn,2);assert.equal(e.api.state.fight.player.mp,row.mp-27);
  assert.ok(!e.get('.solo-projectile'));
  assert.equal(e.get('.companion-panel').dataset.move,'heal');
  assert.match(e.get('.solo-history').textContent,/恢复.*生命/);
  await e.api.openBattle();assert.ok(!e.get('.spirit-faceoff'));assert.ok(!e.get('.fight-float'));
  e.db.close();
});
test('resuming without an active fight reads once, not a recursive refresh loop',async()=>{
  const e=await setup();await e.api.openBattle();
  assert.equal(e.requests.filter(call=>call.url).length,1);assert.match(e.get('.fight-result').textContent,/没有进行中的战斗/);
  e.label('关闭').click();assert.equal(e.api.visible,false);e.db.close();
});

test('寻宝在本人小屋右侧，离开后失效，不在本地伪造成功事件',async()=>{
  const e=await setup({scene:'spiritRoom',server:1}),calls=[];
  e.context.BoxGame={openActivity:(...args)=>calls.push(args)};
  nursery(e);await settle();e.api.close();
  const b=[...e.get('#spiritRoomTools').querySelectorAll('button')].find(el=>el.getAttribute('aria-label')==='精灵寻宝');assert.ok(b);b.click();
  assert.deepEqual(calls,[['spiritTreasure','精灵寻宝']]);
  e.api.sceneChanged();b.click();assert.equal(calls.length,1);
  assert.equal(e.requests.some(r=>r.opts?.method==='POST'),false);
});

test('交通工具的电量和充电按钮读取服务端记录，选车不自动扣卡',async()=>{
  const e=await setup({inventory:{spirits:[],items:[['充电卡','12053',3]],transports:[
    ['40034','飞翔的茶杯',0,'Infinity','car-power-v1:0'],['f6','F6直升机',0,'Infinity','car-power-v1:35400000']
  ]}});
  const opened=[];e.context.BoxGame={openCharge:id=>opened.push(id)};
  e.api.openGarage();assert.equal(e.label('我的赛车').textContent,'我的赛车');assert.match(e.get('.garage-battery').textContent,/电量 0 /);
  assert.equal(e.label('上车').disabled,true);assert.equal(e.label('小车充电').disabled,false);
  e.label('下一辆').click();assert.match(e.get('.garage-battery').textContent,/电量 295 /);
  e.label('小车充电').click();assert.deepEqual(opened,['f6']);
  assert.equal(e.requests.length,0);assert.equal(e.state.inventory.items.length,1);
});

test('个性精灵入口与新手选蛋、孵化、仓库和五个战斗槽分开',async()=>{
  const e=await setup();let opens=0;
  e.context.BoxGame={openCrystalBall(){opens++;}};
  assert.equal(e.api.isPersonalSpirit('pkx'),true);
  for(const id of ['dropBaby','other',null,12])assert.equal(e.api.isPersonalSpirit(id),false);
  e.api.openSpirits();await settle();e.label('个性精灵').click();
  assert.equal(e.get('.starter-choices').children.length,4);
  e.label('木精灵').click();e.label('确认选择精灵').click();await settle();
  e.label('个性精灵').click();e.advance(5100);e.label('取回').click();await settle();
  e.label('个性精灵').click();e.label('精灵背包').click();e.label('个性精灵').click();
  assert.equal(opens,4);assert.equal(e.get('.bag-slots').children.length,5);
  e.api.close();e.db.close();
});

test('小车美容器 · 只允许给当前乘坐的那辆车换色',async()=>{
  const e=await setup({outfit:{hat:'f6'},inventory:{spirits:[],items:[],transports:[['teacup','飞翔的茶杯'],['f6','F6直升机']]}});
  e.context.BoxInventory.describeHat=()=>({attachmentRole:'vehicle'});
  const opened=[];e.context.BoxGame={openCarPaint:id=>opened.push(id)};
  e.api.openGarage('teacup');assert.equal(e.label('小车美容器').disabled,true);
  e.label('下一辆').click();assert.equal(e.label('小车美容器').disabled,false);
  e.label('小车美容器').click();assert.deepEqual(opened,['f6']);assert.equal(e.requests.length,0);
});

test('弹珠糖果放进第七、第八格后，教学战斗翻页仍能实际用药，过期翻页按钮不重复操作',async()=>{
  const e=await setup(),row=await e.born();
  const stock={leaf:1,spring:1,vitality:1,lemon:1,berry:1,20001:1,20002:1,20003:1};
  e.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.medicines',json(?)) WHERE account=?")
    .run(JSON.stringify(stock),e.state.account);
  e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();
  e.label('技能').click();e.label('使用水滴冲击').click();await settle();
  const before=e.requests.length;e.label('道具').click();
  assert.ok(e.label('宠物糖果·甜橙'));assert.equal(e.label('宠物糖果·薄荷'),undefined);
  const arrow=e.label('下一页战斗道具');arrow.click();
  assert.ok(e.label('宠物糖果·薄荷'));assert.ok(e.label('宠物糖果·星光'));
  assert.equal(e.label('下一页战斗道具').disabled,true);
  e.label('上一页战斗道具').click();arrow.click();
  assert.equal(e.label('宠物糖果·薄荷'),undefined);e.label('下一页战斗道具').click();
  assert.equal(e.requests.length,before);e.label('宠物糖果·薄荷').click();await settle();
  assert.equal(e.api.state.fight.turn,2);
  assert.equal(e.api.state.medicines.find(row=>row.id==='20002'),undefined);
  assert.equal(e.api.state.medicines.find(row=>row.id==='20003').count,1);
  assert.deepEqual(e.errors,[]);e.db.close();
});

test('2015 放生箱第二页存放后定位原件，精灵小屋不把随身格数算入仓库页码',async()=>{
  const spirits=Array.from({length:30},(_,i)=>({id:'numbMonkey',instanceId:'pet'+i,xp:410+i,evolution:i%2,location:i<5?'bag':'storage'}));
  const e=await setup({inventory:{spirits,transports:[]}});
  e.context.BoxScenes={current:'spiritRoom'};
  for(let i=18;i<30;i++)e.adopt(e.store.spiritAction(e.state.account,{action:'release',instanceId:'pet'+i}).profile);
  e.api.openSpirits();await settle();e.label('放生箱').click();
  assert.equal(e.get('.storage-count').textContent,'放生箱中共有12只精灵');
  assert.equal(e.get('.storage-page').textContent,'1/2');
  e.label('下一页').click();
  const slots=()=>[...e.get('.storage-grid').querySelectorAll('.storage-slot')];
  assert.equal(e.get('.storage-page').textContent,'2/2');assert.equal(slots().length,3);
  slots()[2].click();assert.equal(e.label('接回精灵').textContent,'存放');
  assert.equal(e.label('培养精灵'),undefined);
  assert.equal(e.label('查看精灵资料'),undefined);
  e.label('接回精灵').click();await settle();await settle();
  assert.equal(e.get('.storage-count').textContent,'仓库中共有14只精灵');
  assert.equal(e.get('.storage-page').textContent,'2/2');
  assert.equal(slots().find(x=>x.getAttribute('aria-pressed')==='true').dataset.instance,'pet29');
  assert.equal(e.api.state.released.length,11);
  assert.equal(e.saved.coins,3000);
  assert.equal(e.saved.inventory.spirits.at(-1).xp,439);
  e.db.close();
});
test('只有放生记录时重新进入优先显示接回，关闭面板后回执不能将面板弹回',async()=>{
  const e=await setup(),pet=await e.born();
  e.adopt(e.store.spiritAction(e.state.account,{action:'release',instanceId:pet.instanceId}).profile);
  e.api.openSpirits();await settle();assert.equal(e.api.mode,'storage');
  assert.equal(e.label('接回精灵').disabled,false);
  e.defer();e.label('接回精灵').click();const req=e.requests.at(-1);
  assert.equal(e.label('接回精灵').disabled,true);
  e.api.sceneChanged();req.resolve();await settle();
  assert.equal(e.api.visible,false);assert.equal(e.state.inventory.spirits[0].instanceId,pet.instanceId);
  e.db.close();
});

test('培养页和背包共用进化预览；按个体显示四种外观，旧确认和重复点击不能扣费',async()=>{
  for(const [id,file] of [['seedBaby','bloom'],['numbMonkey','cool-monkey'],['dropBaby','tide'],['thunderMice','bolt']]){
    const row={id,instanceId:'item',location:'storage',xp:400,hp:8,mp:2};
    const e=await setup({inventory:{spirits:[row],transports:[]}});
    e.api.openGrowth('item');await settle();
    assert.equal(e.api.formArt({id,evolution:0,evolutionStage:1}),'');
    assert.ok(e.api.formArt({id,evolutionStage:1}).endsWith('/'+file+'.svg'));
    assert.equal(e.api.formArt({id,evolution:'1'}),'');
    const writes=()=>e.requests.filter(r=>r.opts?.body?.action==='evolve');
    e.label('进化 100币').click();
    assert.ok(e.get('.evolution-preview').querySelectorAll('.evolution-art').length===2);
    const stale=e.label('确认进化');
    e.adopt(e.store.spiritAction(e.state.account,{action:'buyEgg',id}).profile);
    stale.click();await settle();
    assert.equal(writes().length,0);assert.equal(e.saved.coins,2850);
    e.label('进化 100币').click();
    const confirm=e.label('确认进化');confirm.click();confirm.click();await settle();
    assert.equal(writes().length,1);assert.equal(e.saved.coins,2750);
    assert.ok(e.get('.growth-picture').src.endsWith('/'+file+'.svg'));
    assert.equal(e.label('已进化').disabled,true);
    e.db.close();
  }
});

test('在自己的小屋从背包进入培养，同一只领取后跨到 34 级并返回原槽',async()=>{
  const pets=[{id:'dropBaby',instanceId:'a',xp:0,location:'bag'},{id:'dropBaby',instanceId:'b',xp:22420,location:'bag'}];
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:pets,transports:[]}});
  nursery(e);await settle();e.api.openSpirits('b');await settle();
  e.label('培养精灵').click();await settle();
  assert.equal(e.get('.growth-level-meter').getAttribute('aria-valuenow'),'98');
  assert.match(e.get('.growth-level-meter').textContent,/LV33.*1300 \/ 1320.*LV34/);
  e.label('培养 10币').click();await settle();e.label('返回背包').click();await settle();
  assert.equal(e.label('查看培养').textContent,'培养中');
  e.advance(10000);e.label('查看培养').click();await settle();e.label('领取培养经验').click();await settle();
  assert.equal(e.get('.growth-level-meter').textContent,'LV34 · 已满级');
  assert.equal(e.label('已满级').disabled,true);assert.equal(e.state.coins,2990);
  assert.equal(e.state.inventory.spirits[0].xp,0);assert.equal(e.state.inventory.spirits[1].xp,22440);
  e.label('返回背包').click();await settle();
  assert.equal(e.label('水滴宝宝 LV34').getAttribute('aria-pressed'),'true');e.db.close();
});

test('孵化箱将同种待孵化蛋叠放，单次只取一颗，九槽占满仍能翻页取回',async()=>{
  const e=await setup({coins:5000});
  try{
    const order=(id)=>e.store.spiritAction(e.state.account,{action:'buyEgg',id,incubation:'manual'}).egg;
    const eggs=Array.from({length:11},()=>order('dropBaby'));
    order('seedBaby');order('numbMonkey');
    for(const egg of eggs.slice(0,8))e.store.spiritAction(e.state.account,{action:'startHatch',eggId:egg.eggId});
    e.api.openIncubator();await settle();
    const stack=()=>e.label('选择水滴宝宝的蛋').querySelector('.incubator-stack').textContent;
    assert.equal(stack(),'3');assert.equal(e.get('.incubator-page').textContent,'1/2');
    e.label('选择水滴宝宝的蛋').click();e.label('孵化').click();e.label('确定').click();await settle();
    assert.equal(stack(),'2');assert.equal(e.get('.incubator-capacity').textContent,'孵化槽 9/9');
    assert.equal(e.api.state.eggs[9].startedAt,null);assert.equal(e.label('水精灵的蛋').disabled,false);
    e.label('选择水滴宝宝的蛋').click();assert.equal(e.label('孵化').disabled,true);
    assert.match(e.get('.incubator-full').textContent,/取回/);
    e.label('下一页精灵蛋').click();assert.equal(e.get('.incubator-page').textContent,'2/2');
    assert.equal(e.label('下一页精灵蛋').disabled,true);e.advance(5000);
    e.label('选择水滴宝宝的蛋（孵化槽9）').click();e.label('取回').click();await settle();
    assert.equal(e.api.state.eggs.some(row=>row.eggId===eggs[8].eggId),false);
    e.label('知道了').click();e.label('知道了').click();e.label('上一页精灵蛋').click();
    e.label('选择水滴宝宝的蛋').click();assert.equal(e.label('孵化').disabled,false);
    assert.equal(stack(),'2');assert.equal(e.saved.coins,5000-13*150);
  }finally{e.db.close();}
});

test('图鉴分开点亮物种和进化，按真实位置跳到同种的不同个体',async()=>{
  const pets=[{id:'numbMonkey',instanceId:'infant',location:'bag',xp:40},
    {id:'numbMonkey',instanceId:'evolved',location:'storage',evolution:1,xp:8400},
    {id:'dropBaby',instanceId:'water',location:'bag',xp:0}];
  const e=await setup({scene:'spiritRoom',inventory:{spirits:pets,transports:[]}});
  try{
    e.context.BoxScenes={current:'spiritRoom'};
    e.api.openAlbum('numbMonkey');await settle();
    assert.equal(e.get('.album-progress').textContent,'已发现 2 / 13');
    assert.equal(e.get('.album-evolved').textContent,'已进化 1 / 5');
    assert.equal(e.label('木系 · 尚未发现').disabled,true);
    e.label('水滴宝宝').click();assert.equal(e.label('进化形态').disabled,true);
    e.label('火精灵').click();assert.match(e.get('.album-portrait').src,/numbMonkey\.png$/);
    e.label('进化形态').click();assert.match(e.get('.album-portrait').src,/cool-monkey\.svg$/);
    assert.match(e.get('.album-detail').textContent,/酷酷猴.*爱好：发呆/);
    e.label('在仓库查看酷酷猴').click();await settle();assert.equal(e.get('.storage-name').textContent,'酷酷猴');
    e.api.openAlbum('numbMonkey');await settle();e.label('在背包查看火精灵').click();await settle();
    assert.equal(e.get('.bag-spirit-name').textContent,'火精灵');
    assert.equal(e.requests.some(r=>r.opts?.method==='POST'),false);
  }finally{e.db.close();}
});
test('图鉴能定位放生箱第二页的进化精灵，不发出接回操作',async()=>{
  const pets=Array.from({length:11},(_,i)=>({id:i===10?'numbMonkey':'seedBaby',instanceId:'pet'+i,location:'storage',xp:400,evolution:i===10?1:0}));
  const e=await setup({inventory:{spirits:pets,transports:[]}});
  try{
    for(const p of pets)e.store.spiritAction(e.state.account,{action:'release',instanceId:p.instanceId});
    e.api.openAlbum('numbMonkey');await settle();
    e.label('进化形态').click();e.label('在放生箱查看酷酷猴').click();await settle();
    assert.equal(e.get('.storage-page').textContent,'2/2');
    assert.equal(e.get('.storage-name').textContent,'酷酷猴');
    assert.equal(e.api.state.released.length,11);assert.ok(e.label('接回精灵'));
    assert.equal(e.requests.some(r=>r.opts?.method==='POST'),false);
  }finally{e.db.close();}
});

test('拜访簿：只有自己的小屋可开门，分页、回访、取消确认与离开后丢弃旧答复',async()=>{
  const e=await setup({scene:'spiritRoom',server:1});await e.born();
  e.context.BoxOnline={room:{owner:e.state.account,scene:'spiritRoom',server:1},ready:true,sceneEpoch:7};
  nursery(e);await settle();
  const shortcut=label=>[...e.get('#mapContainer').querySelectorAll('button')].find(el=>el.getAttribute('aria-label')===label);
  const friends=Array.from({length:7},(_,i)=>({account:String(2000000+i),name:'小伙伴'+i,enabled:i<6,visitedAt:i?Date.UTC(2026,0,1,i):null}));
  let calls=[],enabled=false,revision=0,resolve,go=[];
  const data=()=>({account:e.state.account,revision,enabled,friends});
  e.context.BoxAPI.request=async (url,opts)=>{
    calls.push({url,...opts});
    if(opts.method==='POST'){enabled=opts.body.enabled;revision++;}
    return data();
  };
  e.context.BoxSocial={visit:(target,scene,{isCurrent})=>{if(isCurrent())go.push([target,scene]);return false;}};
  shortcut('精灵小屋足迹').click();await settle();
  assert.equal(e.get('.nursery-book-row').querySelector('strong').textContent,'小伙伴6');
  assert.ok(e.get('.nursery-book-row').textContent.includes('01-01 14:00'));
  assert.equal(e.label('回访小伙伴6').disabled,true);e.label('回访小伙伴5').click();await settle();
  assert.deepEqual(go,[['2000005','spiritRoom']]);
  e.label('拜访好友').click();e.label('拜访簿下一页').click();assert.ok(e.label('拜访小伙伴5'));assert.ok(e.label('拜访簿下一页').disabled);
  e.label('开放拜访').click();e.label('再想想').click();assert.equal(calls.length,1);
  e.label('开放拜访').click();e.label('确定开放').click();await settle();assert.ok(e.label('关闭拜访'));
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])),{url:'/api/spirits/visits/door',method:'POST',body:{enabled:true,revision:0},adoptProfile:false});
  e.context.BoxAPI.request=()=>new Promise(done=>{resolve=done;});e.label('刷新拜访簿').click();
  e.context.BoxSocial.ownerForScene=()=>friends[1].account;e.listeners['box:scenechanged']({detail:{id:'spiritRoom'}});
  resolve(data());await settle();assert.equal(e.get('#companionLayer'),null);assert.equal(e.get('.spirit-room-tools'),null);
});

test('成长资质按个体显示，可在仓库名片和背包切换目标，不改现有数据',async()=>{
  const e=await setup({inventory:{spirits:[{id:'numbMonkey',instanceId:'real',xp:8400,evolution:1,location:'bag'},{id:'numbMonkey',instanceId:'room',xp:22440,evolution:0,location:'storage'}]}});
  e.api.openSpirits('real');await settle();e.label('精灵背包').click();e.label('资质资料').click();
  const before=JSON.stringify(e.saved);
  assert.match(e.get('.spirit-aptitude').textContent,/LV21 → 22/);
  e.label('升5级').click();assert.match(e.get('.spirit-aptitude').textContent,/LV21 → 26/);
  e.label('满级').click();assert.match(e.get('.spirit-aptitude').textContent,/LV21 → 34.*14040 经验/);
  e.label('下一级').click();assert.match(e.get('.spirit-aptitude').textContent,/840 经验/);
  e.label('精灵仓库').click();e.label('火精灵，等级34').click();e.label('查看成长资质').click();await settle();
  assert.match(e.get('.spirit-card-detail-content').textContent,/LV34 已满级/);assert.equal(e.label('下一级'),undefined);
  assert.equal(JSON.stringify(e.saved),before);
});

test('四系第二形象：换装取消、确认、图鉴预览、回到原貌不收进化费',async()=>{
  for(const [id,file,first] of [['seedBaby','orchid','bloom'],['dropBaby','aurora','tide'],['numbMonkey','meteor','cool-monkey'],['thunderMice','storm','bolt']]){
    const e=await setup({inventory:{spirits:[{id,instanceId:'chosen',evolution:1,xp:400,location:'bag'}]}});
    e.api.openSpirits('chosen');await settle();e.label('精灵背包').click();
    const before=e.saved;
    e.label('更换进化形象').click();assert.equal(e.get('.spirit-look-strip').querySelectorAll('img').length,2);
    e.label('再想想').click();assert.deepEqual(e.saved,before);
    e.label('更换进化形象').click();e.label('确认更换').click();await settle();
    const src='UI/companions/evolution/'+file+'.svg';
    assert.equal(e.get('.bag-spirit-picture').src,src);assert.ok(fs.existsSync(path.resolve(__dirname,'../public/legacy',src)));
    assert.equal(e.api.formArt({id,evolutionStage:1,appearance:2}),src);
    assert.equal(e.api.formArt({id,evolution:0,appearance:2}),'');
    assert.ok(e.api.formArt({id,evolution:1,appearance:'2'}).endsWith('/'+first+'.svg'));
    e.api.openAlbum(id);await settle();e.label('第二形象').click();assert.equal(e.get('.album-portrait').src,src);
    e.get('.album-locate').click();await settle();assert.equal(e.get('.bag-spirit-picture').src,src);
    e.label('培养精灵').click();await settle();assert.equal(e.get('.growth-picture').src,src);
    e.label('更换进化形象').click();e.label('确认更换').click();await settle();
    assert.ok(e.get('.growth-picture').src.endsWith('/'+first+'.svg'));assert.equal(e.saved.coins,before.coins);
    assert.deepEqual(e.saved.inventory,before.inventory);
  }
});

test('六月精灵 · 试炼页按服务端时钟跨午夜，开战条与活动说明相符',async()=>{
 const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
 try{
  await e.born('numbMonkey');e.context.BoxScenes={current:'spiritRoom'};
  const at=t=>e.advance(Date.parse(t+'+08:00')-e.context.Date.now());
  at('2012-06-20T23:59:59.999');await e.api.openTrial();
  const badge=()=>e.get('.trial-hours');
  assert.match(badge().textContent,/13:00–17:00/);assert.equal(badge().dataset.bonus,'false');
  e.advance(1);assert.match(badge().textContent,/本机6.21–27全天双倍.*30经验/);
  assert.match(badge().title,/不叠加/);assert.equal(badge().dataset.bonus,'true');
  at('2012-06-21T14:00:00');assert.doesNotMatch(badge().textContent,/60 经验/);
  e.api.close();at('2012-06-27T23:59:59.999');await e.api.openTrial();
  assert.equal(badge().dataset.bonus,'true');e.advance(1);assert.equal(badge().dataset.bonus,'false');
  assert.match(badge().textContent,/13:00–17:00/);
  e.api.close();at('2013-06-21T10:00:00');await e.api.openTrial();
  e.get('.storage-slot').click();e.label('开始精灵试炼').click();await settle();
  assert.equal(e.api.state.fight.trialOrigin.xpEvent,'june');
  assert.equal(e.get('.fight-double').textContent,'六月经验 × 2');
 }finally{e.api.close();e.db.close();}
});

test('六月精灵 · 镜像页进出全天时段自动重读，跨日后首胜预告回归日常',async()=>{
 const e=await setup({scene:'mirrorWetland',server:1});
 try{
  await e.born('numbMonkey');
  e.context.BoxScenes={current:'mirrorWetland',scenes:JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1])};
  const at=t=>e.advance(Date.parse(t+'+08:00')-e.context.Date.now());
  at('2012-06-20T23:59:59.999');await e.api.openMirror('100001',()=>{});
  assert.match(e.get('.field-tally').textContent,/剩 92/);
  e.advance(1);await settle();assert.match(e.get('.field-tally').textContent,/剩 184/);
  assert.match(e.get('.field-hours').textContent,/本机 6.21–27 全天 · 首胜双倍/);
  assert.match(e.get('.field-hours').title,/寻蛋和复战不加经验/);
  at('2012-06-28T00:00:00');await settle();
  assert.match(e.get('.field-tally').textContent,/剩 92/);assert.match(e.get('.field-hours').textContent,/13:00–17:00/);
  assert.equal(e.get('.field-hours').dataset.bonus,'false');
  e.api.close();at('2013-06-27T23:59:59.999');await e.api.openMirror('100001',()=>{});
  e.label('选择镜像精灵 火精灵 LV1').click();e.label('挑战邪恶精灵').click();await settle();
  e.api.close();e.advance(1);await e.api.openMirror('100001',()=>{});
  assert.match(e.get('.field-hours').textContent,/按开战时双倍/);assert.match(e.get('.field-tally').textContent,/剩 104/);
  e.label('继续已有战斗').click();await settle();
  for(let i=0;i<9&&e.api.state.fight.status==='active';i++){e.label('使用火焰冲击').click();await settle();}
  e.label('返回镜像光点').click();await settle();
  assert.match(e.get('.spire-target').textContent,/首胜 \+24 经验（六月双倍）/);
 }finally{e.api.close();e.db.close();}
});

test('试炼奖励提示按服务器时间跨入活动，开战后保持加成，到点和关窗不再循环领取',async()=>{
  const e=await setup({scene:'spiritRoom',server:1});await e.born('numbMonkey');
  e.context.BoxScenes={current:'spiritRoom'};
  e.advance(5*3600000-105001);await e.api.openTrial();
  assert.match(e.get('.trial-hours').textContent,/13:00–17:00/);
  e.advance(1);assert.match(e.get('.trial-hours').textContent,/胜利 30 经验.*20 次/);
  e.get('.storage-slot').click();e.label('开始精灵试炼').click();await settle();
  assert.equal(e.api.state.fight.trialOrigin.xpRate,2);assert.equal(e.get('.fight-double').textContent,'胜利经验 × 2');
  e.api.close();assert.equal(e.intervals.size,0);
});

test('小屋首领入口：按真实时段和本人选择出战，取消不发请求，确认后不显示双倍经验',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
  try{
    await e.born('numbMonkey');e.context.BoxScenes={current:'spiritRoom'};
    e.advance(4*3600000-105001);await e.api.openTrial();
    assert.equal(e.get('.trial-boss').disabled,true);
    e.get('.storage-slot').click();assert.equal(e.get('.trial-boss').disabled,true);
    e.advance(1);assert.equal(e.get('.trial-boss').disabled,false);
    const before=e.requests.length;
    e.get('.trial-boss').click();assert.match(e.get('.spirit-decision-box').textContent,/老精灵蛋/);
    e.label('再想想').click();assert.equal(e.requests.length,before);
    e.get('.trial-boss').click();e.label('挑战').click();await settle();
    assert.equal(e.api.state.fight.mode,'boss');assert.equal(e.api.state.fight.enemy.id,'teddyBear');
    assert.match(e.get('.fight-double').textContent,/首领/);assert.equal(e.get('.trial-hours'),null);
  }finally{e.api.close();e.db.close();}
});
test('老精灵不混进四选一和商店，能在图鉴与仓库找到并显示对应的独立站姿',async()=>{
  const pet={id:'luckyCat',instanceId:'cat',xp:4000,location:'storage'};
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[pet],transports:[]}});
  try{
    e.context.BoxScenes={current:'spiritRoom'};e.api.openAlbum('luckyCat');await settle();
    assert.equal(e.get('.album-progress').textContent,'已发现 1 / 13');
    assert.match(e.get('.album-portrait').src,/classic\/luckyCat\.svg$/);
    assert.equal(e.label('进化形态'),undefined);
    e.label('在仓库查看招财猫').click();await settle();assert.equal(e.get('.storage-name').textContent,'招财猫');
    e.api.openIncubator();await settle();assert.equal(e.get('.incubator-buy').children.length,4);
    assert.equal(e.api.formArt({id:'__proto__'}),'');assert.equal(e.api.isFighter('yk'),false);
  }finally{e.api.close();e.db.close();}
});

test('从小屋进入试炼之塔：选将、挑战、读回、首胜、取消恢复、扣费恢复和再次进塔',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
  try{
    await e.born('numbMonkey');e.context.BoxScenes={current:'spiritRoom'};
    await e.api.openTower();
    assert.equal(e.get('.spire-go').disabled,true);assert.equal(e.get('.spire-chart').children.length,8);
    e.label('选择闯塔精灵 火精灵 LV1').click();
    assert.match(e.get('.spire-target').textContent,/种子娃娃.*火系技能克制/);
    const old=e.label('挑战第 1 层');old.click();await settle();
    assert.equal(e.api.state.fight.mode,'tower');assert.equal(e.api.state.fight.tower.advantage,true);
    e.api.close();await e.api.openTower();e.label('继续已有战斗').click();await settle();
    assert.match(e.get('.fight-double').textContent,/第 1 层/);
    for(let i=0;i<9&&e.api.state.fight.status==='active';i++){e.label('使用火焰冲击').click();await settle();}
    assert.equal(e.api.state.fight.status,'won');e.label('返回试炼之塔').click();await settle();
    assert.equal(e.api.state.tower.cleared,1);assert.equal(e.label('挑战第 2 层').disabled,false);
    const coins=e.saved.coins,requests=e.requests.length;
    old.click();e.get('.spire-rest').click();e.label('再想想').click();await settle();
    assert.equal(e.requests.length,requests);
    e.get('.spire-rest').click();e.label('确定').click();await settle();
    assert.equal(e.saved.coins,coins-5);assert.equal(e.get('.spire-rest').disabled,true);
    e.api.close();await e.api.openTower();assert.equal(e.api.state.tower.cleared,1);
    e.listeners['box:scenechanged']();assert.equal(e.api.visible,false);
  }finally{e.api.close();e.db.close();}
});

test('镜像光点：按当前地点选将、续战，返回保留实例，回声簿只打开实际选中的编号',async()=>{
  const e=await setup({scene:'mirrorWetland',server:1});
  try{
    await e.born('numbMonkey');
    const scenes=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1]);
    e.context.BoxScenes={current:'mirrorWetland',scenes};
    const books=[],marks=[],open=key=>books.push(key);
    e.context.BoxMirror={mark:(_,heard,keys)=>{if(!heard)marks.push([...keys]);}};
    assert.equal(e.api.openMirror('echo1037',open),false);
    assert.equal(e.api.openMirror('100008',open),false);
    await e.api.openMirror('100001',open);
    assert.equal(e.get('.spire-go').disabled,true);
    e.label('选择镜像精灵 火精灵 LV1').click();
    assert.match(e.get('.spire-target').textContent,/种子娃娃.*火系克制/);
    e.label('本图收获').click();
    assert.match(e.get('.field-chance').textContent,/30 分钟.*本地概率/);
    const oldBook=e.label('2 号看光点');
    e.label('返回光点').click();oldBook.click();
    assert.match(e.get('.field-find').textContent,/同种蛋 11%.*青草露 30%/);
    const stale=e.label('挑战邪恶精灵');
    assert.match(e.get('.spire-target').textContent,/首胜 \+12 经验（本地）/);
    assert.match(e.get('.field-tally').textContent,/已得 0.*剩 92/);
    e.label('光点 2 水滴宝宝').click();stale.click();await settle();
    assert.match(e.get('.spire-target').textContent,/首胜 \+14 经验/);
    assert.ok(!e.api.state.fight);
    e.label('光点 1 种子娃娃').click();e.label('挑战邪恶精灵').click();await settle();
    assert.equal(e.api.state.fight.mirror.advantage,true);assert.equal(e.api.state.fight.mirror.key,'100001');
    e.api.close();await e.api.openMirror('100004',open);e.label('继续已有战斗').click();await settle();
    assert.match(e.get('.fight-double').textContent,/1 号光点/);
    for(let i=0;i<9&&e.api.state.fight.status==='active';i++){e.label('使用火焰冲击').click();await settle();}
    assert.equal(e.api.state.fight.status,'won');
    assert.match(e.get('.fight-result').textContent,/1\/33.*12 经验/);
    assert.match(e.get('.fight-result').textContent,/种子娃娃蛋 ×1/);
    assert.deepEqual(marks.at(-1),['100001']);
    e.label('返回镜像光点').click();await settle();
    assert.match(e.get('.spire-target').textContent,/已经守住.*首胜 \+12 经验.*火精灵/);
    assert.match(e.get('.field-tally').textContent,/已得 12.*剩 80/);
    assert.match(e.get('.field-find').textContent,/种子娃娃蛋/);
    e.label('本图收获').click();e.label('1 号去孵化').click();await settle();
    assert.equal(e.api.mode,'incubator');assert.match(e.get('.incubator-mirror').textContent,/30 分钟/);
    e.label('孵化').click();e.label('确定').click();await settle();
    assert.equal(e.get('.incubator-remaining').textContent,'30:00');
    e.api.close();await e.api.openMirror('100001',open);
    e.label('本图收获').click();e.label('1 号查看蛋').click();await settle();
    assert.equal(e.get('.incubator-remaining').textContent,'30:00');
    e.api.close();await e.api.openMirror('100001',open);
    e.label('下一处光点').click();e.label('精灵回声簿').click();
    assert.deepEqual(books,['100002']);assert.equal(e.api.visible,false);
    await e.api.openMirror('100001',open);const old=e.label('精灵回声簿');
    e.context.BoxScenes.current='7';old.click();assert.deepEqual(books,['100002']);
    e.listeners['box:scenechanged']();assert.equal(e.api.visible,false);
  }finally{e.api.close();e.db.close();}
});

test('从其他镜面读回未结束的战斗，显示原地提示，禁止异地出招但允许逃跑',async()=>{
  const e=await setup({scene:'mirrorWetland',server:1});
  try{
    const row=await e.born();
    const scenes=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1]);
    e.context.BoxScenes={current:'mirrorWetland',scenes};
    await e.api.openMirror('100001',()=>{});
    e.label('选择镜像精灵 水滴宝宝 LV1').click();e.label('挑战邪恶精灵').click();await settle();
    e.api.close();
    const moved={...e.saved,scene:'mirrorBeach'};
    e.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(moved),moved.account);
    e.context.BoxScenes.current='mirrorBeach';e.adopt(moved);
    await e.api.openMirror('100025',()=>{});e.label('继续已有战斗').click();await settle();
    assert.match(e.get('.solo-away').textContent,/1 号站台的反转湿地/);
    assert.equal(e.label('普攻').disabled,true);assert.equal(e.label('离开战斗').disabled,false);
    e.label('暂离战斗').click();
    assert.equal(e.api.state.fight.status,'active');
    await e.api.openMirror('100025',()=>{});e.label('继续已有战斗').click();await settle();
    e.label('离开战斗').click();await settle();
    assert.equal(e.api.state.fight.status,'abandoned');assert.equal(e.api.state.mirror.won,0);
    assert.equal(e.api.state.fight.instanceId,row.instanceId);
    assert.equal(e.api.mode,'trial');assert.equal(e.get('.spire-title').textContent,'反转海滩13:00–17:00 · 首胜双倍经验');
  }finally{e.api.close();e.db.close();}
});

for(const [species,caption] of [['moneyCat','稀有蛋 · 金钱猫'],['iceBeard','冠军蛋 · 冰胡子']])
test(caption+'优先显示在孵化箱，不影响初始蛋',async()=>{
  const e=await setup({scene:'home',server:1,inventory:{spirits:[],transports:[]}});
  try{
    const {account}=e.saved;
    e.context.BoxScenes={current:'home'};
    const pack={version:1,eggs:[{id:'dropBaby',eggId:'old',startedAt:1,readyAt:5001,starter:true},
      {id:species,eggId:'new',startedAt:null,readyAt:null,manual:true,starter:false}],
      training:[],released:[],fight:null,tutorial:{},trialRewards:{day:0,count:0}};
    e.db.prepare('INSERT OR REPLACE INTO spirit_state VALUES(?,?,?)').run(account,JSON.stringify(pack),Date.now());
    e.api.openIncubator(true,species);await settle();
    assert.equal(e.get('.incubator-name').textContent,caption);
    assert.equal(e.label('孵化').disabled,false);
    assert.equal(e.api.isFighter(species),true);
    assert.ok(e.api.formArt({id:species}).endsWith('classic/'+species+'.svg'));
    e.label('孵化').click();e.label('确定').click();await settle();
    assert.equal(e.api.state.eggs[1].manual,true);assert.ok(e.api.state.eggs[1].startedAt);
    assert.equal(e.api.state.eggs[0].startedAt,1);
  }finally{e.api.close();e.db.close();}
});

test('试炼场闯关 · 普通入口能进出，未确认出战不扣次数，旧按钮不能替玩家开始下一场',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
  try{
    await e.born('numbMonkey');e.context.BoxScenes={current:'spiritRoom'};
    await e.api.openTrial();await settle();
    const old=e.label('闯关拿指南针');
    old.click();await settle();
    assert.equal(e.api.state.course.entries,0);assert.equal(e.get('.spire-go').disabled,true);
    e.label('选择闯关精灵 火精灵 LV1').click();
    const start=e.label('挑战第 1 关');
    start.click();start.click();await settle();
    assert.equal(e.api.state.course.entries,1);assert.equal(e.api.state.fight.mode,'course');
    e.api.close();await e.api.openCourse();e.label('继续已有战斗').click();await settle();
    assert.match(e.get('.fight-double').textContent,/每日闯关.*第 1 关/);
    for(let n=0;n<7&&e.api.state.fight.status==='active';n++){e.label('使用火焰冲击').click();await settle();}
    assert.match(e.get('.fight-result').textContent,/指南针 \+1/);
    e.label('返回每日闯关').click();await settle();
    assert.equal(e.api.state.course.cleared,1);assert.equal(e.label('挑战第 2 关').disabled,false);
    assert.match(e.get('.course-stock').textContent,/指南针 × 1/);
    const requests=e.requests.length;old.click();start.click();await settle();
    assert.equal(e.requests.length,requests);
    e.label('普通试炼').click();await settle();
    assert.ok(e.label('闯关拿指南针'));assert.ok(!e.get('.course-stock'));
  }finally{e.api.close();e.db.close();}
});


test('密使双宝箱 · 开一箱后显示已领取，重进只可点另一箱',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
  try{
    await e.born('numbMonkey');e.context.BoxScenes={current:'spiritRoom'};
    const chest={stage:3,fightId:'local-double',limit:2,picked:[]};
    e.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.courseChest',json(?))").run(JSON.stringify(chest));
    await e.api.openCourse();
    assert.match(e.get('.spire-target').textContent,/密使双宝箱.*还可开 2 个/);
    const first=e.label('领取蓝泉水');
    first.click();first.click();await settle();
    assert.equal(e.requests.filter(v=>v.opts?.body?.action==='openCourseChest').length,1);
    assert.equal(e.label('领取蓝泉水'),undefined);assert.match(e.get('.course-received').textContent,/蓝泉水 已领取/);
    e.api.close();await e.api.openCourse();
    assert.match(e.get('.spire-target').textContent,/还可开 1 个/);
    const n=e.requests.length;first.click();await settle();assert.equal(e.requests.length,n);
    e.label('领取柠檬味胶囊').click();await settle();
    assert.equal(e.api.state.course.chest,undefined);assert.equal(e.api.state.course.opened.ordinal,2);
    assert.equal(e.get('.course-received'),null);assert.equal(e.errors.length,0);
  }finally{e.api.close();e.db.close();}
});


async function trialOffer(balance=79){
  let service={balance,revision:1},held=false,shown=service;
  const scope={account:'1000001',scene:'spiritRoom',server:1};
  const e=await setup({...scope,visitOwner:scope.account},{
    getBoxCrystals:()=>({boxCrystals:service}),
    purchaseBoxCrystalItem:(_,b)=>{
      const receipt={id:'f0ca31d5-c264-40d8-b621-2dda3a42fa50',requestId:b.requestId,
        itemId:b.itemId,kind:'shopPurchase',currency:'crystals',crystalsSpent:79,createdAt:105000,
        walletRevision:2,balanceBefore:balance,balanceAfter:balance-79};
      service={balance:receipt.balanceAfter,revision:2};
      return {receipt,boxCrystals:service};
    }
  });
  e.context.BoxScenes={current:'spiritRoom'};
  e.context.BoxCrystals={
    get state(){return {canTrade:!held,boxCrystals:shown,scope};},
    get snapshot(){return shown;},
    capture:()=>scope,uuid:()=> '4f289fce-1b47-4780-843c-d9f6f07dfcbb',
    reserveOperation(){if(held)return null;held=true;return ()=>{held=false;};},
    accept(data){shown=data.boxCrystals;return true;}
  };
  await e.born('numbMonkey');
  e.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.course',json(?))").run(JSON.stringify({day:0,entries:5,cleared:0}));
  await e.api.openCourse();
  return e;
}

test('试炼加次 · 余额不足不能买，取消不扣，旧按钮与双击不重复写入，使用时带上原机会',async()=>{
  const poor=await trialOffer(78);
  try{
    assert.equal(poor.get('.course-purchase').disabled,true);assert.match(poor.get('.course-funds').textContent,/还差 1/);
  }finally{poor.api.close();poor.db.close();}
  const e=await trialOffer();
  try{
    const payments=()=>e.requests.filter(r=>r.opts?.body?.action==='buyCourseEntry');
    const old=e.get('.course-purchase');
    old.click();assert.match(e.get('.spirit-decision-box').textContent,/79 → 0/);
    const cancel=e.label('确认加次');
    e.label('再想想').click();cancel.click();old.click();await settle();assert.equal(payments().length,0);
    e.get('.course-purchase').click();e.defer();const confirm=e.label('确认加次');
    confirm.click();confirm.click();await settle();
    assert.equal(payments().length,1);assert.equal(e.context.BoxCrystals.state.canTrade,false);
    e.defer(false);payments()[0].resolve();await settle();
    assert.equal(e.context.BoxCrystals.state.canTrade,true);
    assert.equal(e.context.BoxCrystals.snapshot.balance,0);assert.equal(e.get('.course-purchase'),null);
    assert.match(e.get('.spire-rule').textContent,/已购机会/);
    const pass=e.api.state.course.chanceId;
    e.label('选择闯关精灵 火精灵 LV1').click();e.label('额外挑战第 1 关').click();await settle();
    assert.ok(pass);assert.equal(e.api.state.fight.course.chanceId,pass);
    assert.equal(e.api.state.course.entries,6);assert.equal(e.api.state.course.chanceId,undefined);
  }finally{e.api.close();e.db.close();}
});

test('试炼加次 · 回执错单或丢失只重读当前机会，不重复下单或沿用错误余额',async()=>{
  for(const missing of [false,true]){
    const e=await trialOffer();
    try{
      const send=e.context.BoxAPI.request;
      e.context.BoxAPI.request=async(url,opts)=>{
        const result=await send(url,opts);
        if(opts?.body?.action==='buyCourseEntry'){
          if(missing)throw Error('回执超时');
          result.purchase.requestId='another-payment';result.boxCrystals={balance:999,revision:2};
        }
        return result;
      };
      e.get('.course-purchase').click();e.label('确认加次').click();await settle();await settle();
      assert.equal(e.errors.length,1);assert.equal(e.context.BoxCrystals.snapshot.balance,0);
      assert.equal(e.context.BoxCrystals.state.canTrade,true);assert.ok(e.api.state.course.chanceId);
      assert.equal(e.requests.filter(r=>r.opts?.body?.action==='buyCourseEntry').length,1);
      assert.equal(e.get('.course-purchase'),null);
    }finally{e.api.close();e.db.close();}
  }
});

require('./helpers/mirror-party-client.cjs')({setup,settle});

test('轮换试炼独立于单独试炼，确认后按手选顺序开场，等待换将时旧按钮只提交一次',async t=>{
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[
    {id:'dropBaby',instanceId:'water1',location:'bag'},{id:'dropBaby',instanceId:'water2',location:'bag'},
    {id:'numbMonkey',instanceId:'fire',location:'storage'}
  ]}});
  t.after(()=>e.db.close());e.context.BoxScenes={current:'spiritRoom'};
  await e.api.openTrial();const slots=[...e.get('.storage-grid').querySelectorAll('button')];
  slots[1].click();e.label('轮换试炼').click();
  assert.equal(e.get('.party-preview').children.length,2);e.label('再想想').click();assert.equal(e.api.state.fight,null);
  e.label('轮换试炼').click();e.label('轮换出战').click();await settle();
  assert.equal(e.api.state.fight.party.activeId,'water2');
  e.label('更换精灵').click();assert.ok(e.get('.party-tray'));
  assert.equal(e.label('换上第 1 只精灵 水滴宝宝').disabled,true);
  e.defer();const next=e.label('换上第 2 只精灵 水滴宝宝');
  next.click();next.click();const writes=e.requests.filter(r=>r.opts?.body?.move==='switch');
  assert.equal(writes.length,1);assert.equal(writes[0].opts.body.nextId,'water1');
  assert.equal(e.api.state.fight.party.activeId,'water2');e.defer(false);writes[0].resolve();await settle();
  assert.equal(e.api.state.fight.party.activeId,'water1');assert.equal(e.api.state.fight.turn,1);
  assert.ok(e.get('.solo-tray'));e.label('离开战斗').click();await settle();
  assert.equal(e.get('.bag-spirit-name').textContent,'水滴宝宝');
});
test('轮换中倒下仅可换将或离场，重进后继续，结算逐只列出伤害及经验',async t=>{
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[
    {id:'dropBaby',instanceId:'first',hp:1,location:'bag'},{id:'numbMonkey',instanceId:'other',location:'bag'}
  ]}});
  t.after(()=>e.db.close());e.context.BoxScenes={current:'spiritRoom'};
  await e.api.openTrial();e.label('轮换试炼').click();e.label('轮换出战').click();await settle();
  e.label('普攻').click();await settle();
  for(const label of ['技能','普攻','道具','请选择接替精灵','换上第 1 只精灵 水滴宝宝'])assert.equal(e.label(label).disabled,true);
  e.api.close();await e.api.openTrial();e.label('继续已有试炼').click();await settle();
  assert.ok(e.get('.party-tray'));e.label('换上第 2 只精灵 火精灵').click();await settle();
  for(let i=0;i<7&&e.api.state.fight.status==='active';i++){
    e.get('.fight-action-element').click();await settle();
  }
  assert.equal(e.api.state.fight.status,'won');
  assert.match(e.get('.party-result').textContent,/水滴宝宝.*倒下.*火精灵.*实际经验/);
  assert.equal(e.saved.inventory.spirits[0].xp,0);assert.ok(e.saved.inventory.spirits[1].xp>0);
});
test('换将回执与选中实例不一致只重读，不重复换将',async t=>{
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[
    {id:'thunderMice',instanceId:'one',location:'bag'},{id:'numbMonkey',instanceId:'two',location:'bag'}
  ]}});
  t.after(()=>e.db.close());e.context.BoxScenes={current:'spiritRoom'};
  await e.api.openTrial();e.label('轮换试炼').click();e.label('轮换出战').click();await settle();
  const api=e.context.BoxAPI,request=api.request,reads=e.requests.length;
  api.request=async(url,opts)=>{
    const r=await request(url,opts);
    if(opts?.body?.move==='switch')r.spirits.fight.party.activeId='one';
    return r;
  };
  e.label('更换精灵').click();e.label('换上第 2 只精灵 火精灵').click();await settle();
  assert.ok(e.errors.some(err=>err.message.includes('换将回执')));
  assert.equal(e.requests.slice(reads).filter(r=>r.opts?.body?.move==='switch').length,1);
  assert.equal(e.requests.at(-1).url,'/api/spirits');assert.equal(e.api.state.fight.party.activeId,'two');
});

test('镜像寻蛋 · 旧星章备战、失效按钮、收获登记和普通首胜分栏',async()=>{
  const e=await setup({scene:'mirrorWetland',server:1});
  try{
    await e.born('numbMonkey');
    const scenes=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1]);
    e.context.BoxScenes={current:'mirrorWetland',scenes};
    e.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.mirrorWins',json_array('100001'))").run();
    await e.api.openMirror('100001',()=>{});
    e.label('再战寻蛋').click();e.label('选择镜像精灵 火精灵 LV1').click();
    const stale=e.label('开始寻蛋战');assert.equal(stale.disabled,false);
    e.label('返回普通光点').click();stale.click();assert.ok(!e.api.state.fight);
    e.label('本图收获').click();e.label('寻蛋记录').click();e.label('1 号去寻蛋').click();
    e.label('开始寻蛋战').click();await settle();
    assert.match(e.get('.fight-double').textContent,/寻蛋/);
    for(let i=0;i<9&&e.api.state.fight.status==='active';i++){e.label('使用火焰冲击').click();await settle();}
    assert.match(e.get('.fight-result').textContent,/寻蛋第 1 次胜利.*\n种子娃娃蛋/);
    assert.doesNotMatch(e.get('.fight-result').textContent,/争霸赛|丝带|经验/);
    e.label('返回镜像光点').click();await settle();
    assert.equal(e.label('再战寻蛋'),undefined);
    e.label('本图收获').click();assert.ok(e.label('1 号去孵化'));
    e.label('首胜收获').click();assert.match(e.get('.field-prize').textContent,/旧战报/);
    e.label('寻蛋记录').click();e.label('1 号去孵化').click();await settle();
    assert.match(e.get('.incubator-mirror').textContent,/30 分钟/);
  }finally{e.api.close();e.db.close();}
});

test('密使恢复 · 余额为零也可从培养页免费恢复，取消、旧确认和满状态不能重复提交',async()=>{
  const pet={id:'numbMonkey',instanceId:'free-fire',xp:0,evolution:0,location:'storage',hp:43,mp:20};
  const e=await setup({coins:0,inventory:{spirits:[pet],transports:[]}},
    {activeTrial:()=>({expiresAt:900000})});
  try{
    e.api.openGrowth(pet.instanceId);await settle();
    const click=()=>e.label('密使免费恢复').click();
    click();assert.match(e.get('.spirit-decision').textContent,/HP 43 → 100.*MP 20 → 80.*\n密使免费恢复/);
    const stale=e.label('确定');
    e.label('再想想').click();stale.click();await settle();
    assert.equal(e.saved.inventory.spirits[0].hp,43);
    click();const accept=e.label('确定');accept.click();accept.click();await settle();
    const writes=e.requests.filter(r=>r.opts?.body?.action==='rest');
    assert.equal(writes.length,1);
    assert.deepEqual({...writes[0].opts.body},{action:'rest',instanceId:pet.instanceId,trialUntil:900000,
      price:0,expectedRevision:e.saved.revision-1,confirmed:true});
    assert.equal(e.saved.coins,0);assert.equal(e.saved.inventory.spirits[0].hp,100);
    assert.equal(e.label('密使免费恢复').disabled,true);
    assert.match(e.get('.companion-status').textContent,/密使免费/);
  }finally{e.api.close();e.db.close();}
});

test('密使恢复 · 镜像备战确认期间资格到期，旧确认不能直接转成付费操作',async()=>{
  const pet={id:'seedBaby',instanceId:'free-wood',xp:0,location:'bag',hp:50,mp:20};
  const e=await setup({scene:'mirrorWetland',server:1,inventory:{spirits:[pet],transports:[]}},
    {activeTrial:(a,now)=>now<100100?{expiresAt:100100}:null});
  try{
    const scenes=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1]);
    e.context.BoxScenes={current:'mirrorWetland',scenes};
    await e.api.openMirror('100001',()=>{});
    e.get('.spire-pet').click();e.label('密使免费恢复').click();e.advance(100);
    e.label('确定').click();await settle();await settle();
    assert.equal(e.saved.coins,3000);assert.equal(e.saved.inventory.spirits[0].hp,50);
    e.label('恢复 · 5币').click();e.label('确定').click();await settle();
    assert.equal(e.saved.coins,2995);assert.equal(e.saved.inventory.spirits[0].hp,110);
  }finally{e.api.close();e.db.close();}
});

test('成长礼 · 选中后可取消，旧确认失效，领取后打开指定蛋，取回可去图鉴',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[
    {id:'dropBaby',level:10,instanceId:'level-water',location:'storage'}],transports:[]}});
  try{
    nursery(e);await settle();
    const open=async()=>{e.get('.spirit-room-level').click();await settle();};
    await open();
    assert.equal(e.label('免费领取').disabled,true);
    e.label('选择成长礼 雷精灵的蛋').click();
    e.label('免费领取').click();const stale=e.label('确定');
    e.label('再想想').click();e.label('选择成长礼 呆呆猴的蛋').click();stale.click();
    assert.equal(e.api.state.eggs.length,0);
    e.label('免费领取').click();e.label('确定').click();await settle();
    assert.equal(e.api.state.eggs.length,1);assert.equal(e.api.state.eggs[0].id,'numbMonkey');
    assert.equal(e.saved.coins,3000);assert.equal(e.label('免费领取'),undefined);
    assert.equal(e.label('选择成长礼 雷精灵的蛋').disabled,true);
    e.label('查看孵化箱').click();await settle();
    assert.equal(e.get('.incubator-name').textContent,'呆呆猴的蛋');
    e.label('孵化').click();e.label('确定').click();await settle();e.advance(5000);
    e.label('取回').click();await settle();e.api.close();await open();
    assert.equal(e.api.state.eggs.length,0);assert.ok(e.api.state.discovered.includes('numbMonkey'));
    assert.match(e.get('.level-egg-tip').textContent,/已孵化取回/);
    e.label('查看图鉴').click();await settle();assert.equal(e.api.mode,'album');
  }finally{e.api.close();e.db.close();}
});

test('成长礼 · 看门槛去培养，换场后旧按钮不会替玩家操作',async()=>{
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[
   {id:'seedBaby',level:3,instanceId:'minor',location:'storage'},
   {id:'dropBaby',level:9,instanceId:'senior',location:'storage'}],transports:[]}});
  try{
    nursery(e);e.get('.spirit-room-basket').click();await settle();
    e.label('10 级成长礼').click();await settle();
    assert.match(e.get('.level-egg-tip').textContent,/当前最高 9 级，还差 1 级/);
    assert.equal(e.label('免费领取'),undefined);const old=e.label('去培养');old.click();await settle();
    assert.equal(e.api.mode,'growth');
    e.context.BoxScenes.current='4';e.listeners['box:scenechanged']({detail:{id:'4'}});
    old.click();assert.equal(e.api.visible,false);assert.equal(e.get('.spirit-room-level'),null);
  }finally{e.api.close();e.db.close();}
});

test('勇闯试炼场 · 第一次可领初始蛋，老玩家能从通关回执回榜，错周、错关和假单号不显示',async()=>{
 const first=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
 try{
  first.context.BoxScenes={current:'spiritRoom'};await first.api.openCourse();
  first.label('免费领精灵蛋').click();await settle();
  assert.equal(first.api.mode,'starter');assert.equal(first.api.state.eggs.length,0);
 }finally{first.api.close();first.db.close();}
 const week=-28800000;
 for(const change of [null,w=>w.source='other',w=>w.amount=40,w=>w.week++,w=>w.total=3,w=>w.itemId='60020']){
  const wings={slot:()=>week,course(account,f){
   const w={week,itemId:'60015',kind:'course',amount:20,total:20,plays:1,source:'course:'+f.fightId};
   change?.(w);return w;
  }};
  const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'},{season:{wings}});
  try{
   let opens=0;
   e.context.BoxGame={openWingBoard:()=>opens++};e.context.BoxScenes={current:'spiritRoom'};
   await e.born('numbMonkey');e.advance(3*86400000);
   await e.api.openCourse();await settle();assert.match(e.get('.course-season').textContent,/勇气之翼 × 20/);
   e.label('选择闯关精灵 火精灵 LV1').click();e.label('挑战第 1 关').click();await settle();
   assert.match(e.get('.fight-double').textContent,/勇闯试炼场/);
   for(let i=0;i<9&&e.api.state.fight.status==='active';i++){e.label('使用火焰冲击').click();await settle();}
   assert.match(e.get('.fight-result').textContent,/指南针 \+1/);
   const button=e.get('.fight-wings');
   if(change){assert.equal(button,null);continue;}
   assert.match(button.textContent,/勇气之翼 \+20/);const count=e.requests.length;
   button.click();button.click();assert.equal(opens,1);assert.equal(e.requests.length,count);
   assert.equal(e.get('#companionLayer'),null);assert.equal(e.errors.length,0);
  }finally{e.api.close();e.db.close();}
 }
});

test('闯关换日 · 试炼场按服务端重读剩余次数和参赛资格，保留选将，旧按钮不发起战斗',async()=>{
 const day=86400000,week=-28800000;
 const wings={slot:(account,kind,time)=>kind==='course'&&time>=week+3*day&&time<week+5*day?week:null};
 const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'},{season:{wings}});
 try{
  e.context.BoxScenes={current:'spiritRoom'};
  await e.born('numbMonkey');
  const at=when=>e.advance(when-e.context.Date.now());
  at(week+day*3-100);await e.api.openCourse();
  e.label('选择闯关精灵 火精灵 LV1').click();
  const before=e.requests.length,old=e.label('挑战第 1 关');
  assert.equal(old.disabled,false);assert.equal(e.get('.course-season'),null);
  for(const d of [3,4,5]){
   at(week+day*d);await settle();await settle();
   assert.equal(e.requests.length,before+d-2);
   assert.equal(e.requests.at(-1).url,'/api/spirits');
   assert.equal(e.requests.at(-1).opts.body,undefined);
   assert.equal(e.api.state.course.day,d);
   if(d===5)assert.equal(e.get('.course-season'),null);
   else assert.match(e.get('.course-season').textContent,/勇气之翼 × 20/);
   assert.equal(e.label('挑战第 1 关').disabled,false);
   old.click();await settle();assert.equal(e.requests.length,before+d-2);
   assert.equal(e.api.state.course.entries,0);
  }
  e.api.close();assert.equal(e.intervals.size,0);
 }finally{e.api.close();e.db.close();}
});

test('镜像整点刷新 · 已选精灵保留，开战倍率和已得经验不会被五点后的新报价覆盖',async()=>{
 const e=await setup({scene:'mirrorWetland',server:1});
 try{
  await e.born('numbMonkey');
  const scenes=JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1]);
  e.context.BoxScenes={current:'mirrorWetland',scenes};
  const at=t=>e.advance(t-e.context.Date.now());
  at(5*3600000-1);await e.api.openMirror('100001',()=>{});
  e.label('选择镜像精灵 火精灵 LV1').click();const count=e.requests.length;
  assert.match(e.get('.field-tally').textContent,/剩 92/);
  at(5*3600000);await settle();await settle();
  assert.equal(e.requests.length,count+1);assert.match(e.get('.field-tally').textContent,/剩 184/);
  assert.match(e.get('.field-hours').textContent,/首胜双倍进行中/);
  assert.match(e.get('.mirror-double').textContent,/首胜 \+24 经验/);
  const go=e.label('挑战邪恶精灵');assert.equal(go.disabled,false);
  at(9*3600000-10);go.click();await settle();
  assert.match(e.get('.fight-double').textContent,/双倍/);
  e.api.close();at(9*3600000);
  await e.api.openMirror('100001',()=>{});assert.match(e.get('.field-tally').textContent,/剩 104/);
  assert.match(e.get('.field-hours').textContent,/按开战时双倍/);
  e.label('继续已有战斗').click();await settle();
  for(let i=0;i<9&&e.api.state.fight.status==='active';i++){e.label('使用火焰冲击').click();await settle();}
  assert.match(e.get('.fight-result').textContent,/双倍经验[\s\S]*24 经验/);
  e.label('返回镜像光点').click();await settle();
  assert.match(e.get('.field-tally').textContent,/已得 24.*剩 80/);
  e.label('光点 2 水滴宝宝').click();assert.match(e.get('.spire-target').textContent,/首胜 \+14 经验/);
  e.api.close();assert.equal(e.intervals.size,0);
 }finally{e.api.close();e.db.close();}
});

test('七月暑期时段 · 普通试炼和镜像都在下午 4 点结束，八月下旬则为 5 点',async()=>{
 const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
 try{
  await e.born('numbMonkey');e.context.BoxScenes={current:'spiritRoom'};
  const at=t=>e.advance(Date.parse(t+'+08:00')-e.context.Date.now());
  at('2012-07-19T12:59:59');await e.api.openTrial();
  assert.match(e.get('.trial-hours').textContent,/13:00–16:00/);
  at('2012-07-19T13:00:00');assert.match(e.get('.trial-hours').textContent,/胜利 30 经验/);
  at('2012-07-19T16:00:00');assert.match(e.get('.trial-hours').textContent,/13:00–16:00/);
  e.api.close();
  const moved={...e.saved,scene:'mirrorWetland',visitOwner:''};
  e.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(moved),moved.account);
  e.context.BoxScenes={current:'mirrorWetland',scenes:JSON.parse(fs.readFileSync(path.join(__dirname,'../public/legacy/local-scenes.js'),'utf8').match(/const SCENES = (.*);/)[1])};
  e.adopt(moved);at('2012-08-01T16:00:00');await e.api.openMirror('100001',()=>{});
  assert.match(e.get('.field-hours').textContent,/13:00–16:00/);assert.match(e.get('.field-tally').textContent,/剩 92/);
  e.api.close();at('2012-08-22T16:00:00');await e.api.openMirror('100001',()=>{});
  assert.match(e.get('.field-hours').textContent,/13:00–17:00/);assert.match(e.get('.field-tally').textContent,/剩 184/);
 }finally{e.api.close();e.db.close();}
});

test('精灵陪练 · 授权弹窗只显示正在培养的精灵，取消和旧按钮不变更范围',async()=>{
  const {sportsClock}=await import('../server/sports-season.mjs');
  for(const contest of [true,false]){
    const pet={id:'dropBaby',instanceId:'water',xp:0,location:'storage'};
    const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001',inventory:{spirits:[pet],transports:[]}},
      {season:{unity:{period:(_,time)=>contest?sportsClock(time).week:null}},
       visits:{spiritDoor:()=>({enabled:true,revision:1}),practiceRemaining:()=>2}});
    nursery(e);await settle();e.api.openGrowth('water');await settle();e.label('培养 10币').click();await settle();
    e.label('开放陪练').click();
    const stale=e.label('全部好友'),copy=e.get('.practice-choice').textContent;
    assert.match(copy,/水滴宝宝今天还可接受 2 次挑战/);
    assert.doesNotMatch(copy,/undefined|技能|余额/);
    assert.ok(e.get('.spirit-decision-art'));assert.ok(!e.get('.skill-compare'));
    assert.equal(!!e.label('仅参赛好友'),contest);
    const n=e.requests.length;e.label('再想想').click();stale.click();
    assert.equal(e.requests.length,n);
    e.label('开放陪练').click();e.label('全部好友').click();await settle();
    assert.equal(e.requests.filter(r=>r.opts?.body?.audience==='friends').length,1);
    assert.ok(e.label('停止陪练'));
    assert.match(e.get('.growth-rule-notice').textContent,/全部好友可挑战/);
    e.label('停止陪练').click();await settle();assert.ok(e.label('开放陪练'));
    if(contest){
      e.label('开放陪练').click();e.label('仅参赛好友').click();await settle();
      assert.match(e.get('.growth-rule-notice').textContent,/仅参赛好友可挑战/);
    }
    e.db.close();
  }
});

test('夏日赠礼 · 十四种精灵药品可跨页定位与使用，战斗第三页可用最后一种',async()=>{
  const e=await setup(),row=await e.born();
  const stock={leaf:1,spring:1,vitality:1,lemon:1,berry:1,20001:1,20002:1,20003:1,
    mousse:1,kaleidoscope:1,summerPower:1,summerNutrition:1,summerFruit:1,summerJuice:1};
  e.db.prepare("UPDATE spirit_state SET data=json_set(data,'$.medicines',json(?)) WHERE account=?")
    .run(JSON.stringify(stock),e.state.account);
  e.api.openMedicines('summerNutrition');await settle();
  assert.equal(e.label('小型营养药剂').dataset.focus,'true');
  const list=()=>e.get('.spirit-medicine-grid').children;
  assert.equal(list().length,10);assert.ok(e.label('下一页精灵道具').disabled);
  assert.equal(e.label('天然果味饮料').disabled,true);
  const before=e.requests.length;
  e.label('上一页精灵道具').click();assert.equal(e.label('小型营养药剂'),undefined);
  assert.equal(e.label('上一页精灵道具').disabled,true);assert.ok(e.label('又一喜万花筒'));
  e.label('下一页精灵道具').click();assert.equal(e.label('强力药剂').dataset.focus,'true');
  assert.equal(e.requests.length,before);assert.equal(list().length,10);
  e.api.openGrowth(row.instanceId);await settle();e.label('教学战斗').click();await settle();
  e.label('技能').click();e.label('使用水滴冲击').click();await settle();e.label('道具').click();
  e.label('下一页战斗道具').click();e.label('下一页战斗道具').click();
  assert.equal(e.label('下一页战斗道具').disabled,true);
  e.label('天然果味饮料').click();await settle();
  assert.equal(e.api.state.medicines.find(r=>r.id==='summerJuice'),undefined);
  assert.equal(e.api.state.medicines.find(r=>r.id==='summerNutrition').count,1);
});

for(const legacy of [true,false])test('营救米诺 · '+(legacy?'旧局':'四守卫')+'战前恢复确认重绘后仍核对费用和体力，依照服务端目标出战并回宫',async()=>{
 const e=await setup({scene:'trialCave',server:1,visitOwner:'1000001'});
 try{
  const pet=await e.born('numbMonkey');
  const book=e.store.getSpirits(e.state.account).spirits.mino;
  const {spirits}=e.store.spiritAction(e.state.account,{action:'startMino',server:1,day:book.day,used:0,previous:null,confirmed:true});
  if(legacy)e.db.prepare("UPDATE spirit_state SET data=json_remove(data,'$.mino.revision') WHERE account=?").run(e.state.account);
  const moved={...e.saved,scene:'trialWater'};
  const row=moved.inventory.spirits[0];row.hp=0;row.mp=2;
  e.db.prepare('UPDATE users SET profile=? WHERE account=?').run(JSON.stringify(moved),moved.account);
  e.context.BoxScenes={current:'trialWater',scenes:{trialWater:{sanctuary:true}}};
  e.adopt(moved);
  await e.api.openTrial();await settle();
  assert.match(e.get('.storage-count').textContent,/水神的小喽喽甲/);
  assert.ok(e.get('.storage-count').textContent.includes(legacy?'1/3':'1/5'));
  e.label('选择试炼精灵 '+pet.name+' LV1').click();
  assert.equal(e.label('开始精灵试炼').disabled,true);
  e.get('.mino-rest').click();e.label('再想想').click();
  assert.equal(e.saved.coins,3000);assert.equal(e.saved.inventory.spirits[0].hp,0);
  e.get('.mino-rest').click();const yes=e.label('确定');yes.click();yes.click();await settle();
  assert.equal(e.requests.filter(r=>r.opts?.body?.action==='rest').length,1);
  const fresh=e.saved.inventory.spirits[0];
  assert.equal(e.saved.coins,2995);assert.equal(fresh.hp,fresh.stats.maxHp);assert.equal(fresh.mp,fresh.stats.maxMp);
  assert.equal(e.get('.mino-rest').disabled,true);
  e.label('开始精灵试炼').click();await settle();
  assert.equal(e.requests.find(r=>r.opts?.body?.action==='startFight').opts.body.mino,spirits.mino.gates[1].next.ticket);
  assert.equal(e.api.mode,'fight');assert.equal(e.api.state.fight.enemy.name,'水神的小喽喽甲');
  for(let i=0;i<8&&e.api.state.fight.status==='active';i++){e.label('使用火焰冲击').click();await settle();}
  assert.equal(e.api.state.fight.status,'won');
  assert.match(e.get('.fight-result').textContent,legacy?/本宫 1 \/ 3/:/本宫 1 \/ 5/);
  e.get('.fight-action-done').click();await settle();
  await e.api.openTrial();assert.match(e.get('.storage-count').textContent,/水神的小喽喽乙/);
 }finally{e.db.close();}
});

test('冰冰小不点 · 暑期赠礼和另两只水系精灵分别点亮，图鉴能定位仓库，普通商店仍只卖四种',async()=>{
  const pet={id:'frostDrop',instanceId:'ice',xp:0,location:'storage'};
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[pet],transports:[]}});
  try{
    e.context.BoxScenes={current:'spiritRoom'};e.api.openAlbum('frostDrop');await settle();
    assert.equal(e.get('.album-progress').textContent,'已发现 1 / 13');
    assert.equal(e.get('.album-pages').children.length,13);
    assert.match(e.get('.album-portrait').src,/classic\/frostDrop\.svg$/);
    assert.match(e.get('.album-detail').textContent,/暑期精灵 · 无进化/);
    assert.equal(e.label('进化形态'),undefined);
    assert.equal(e.label('冠军礼包 · 水系 · 尚未发现').disabled,true);
    assert.equal(e.label('老精灵蛋 · 水系 · 尚未发现').disabled,true);
    e.label('在仓库查看冰冰小不点').click();await settle();
    assert.equal(e.get('.storage-name').textContent,'冰冰小不点');
    e.api.openIncubator();await settle();
    assert.equal(e.get('.incubator-buy').children.length,4);
    assert.doesNotMatch(e.get('.incubator-buy').textContent,/冰冰小不点/);
  }finally{e.api.close();e.db.close();}
});

async function hatchForCourse(t,route='direct'){
 const e=await setup({scene:'spiritRoom',server:1,visitOwner:'1000001'});
 t.after(()=>{e.api.close();e.db.close();});
 const tap=async text=>{const b=e.label(text);assert.ok(b&&!b.disabled,text);b.click();await settle();};
 e.context.BoxScenes={current:'spiritRoom'};
 e.context.BoxOnline={ready:true,sceneEpoch:8};
 await e.api.openCourse();await tap('免费领精灵蛋');await tap('火精灵');
 await tap('确认选择精灵');assert.equal(e.api.mode,'welcome');
 assert.ok(e.label('去孵化初始蛋'));
 assert.ok(e.api.state.eggs[0].starter&&!e.api.state.eggs[0].startedAt);
 if(route==='reopen'){
  await tap('关闭');await e.api.openCourse();await tap('去孵化箱');
 }else if(route==='guide'){
  await tap('查看精灵攻略');await tap('去孵化');
 }else if(route==='basket'){
  await tap('关闭');e.api.openSpirits();await settle();
  assert.equal(e.label('孵化').disabled,true);
  await tap('选择呆呆猴的蛋');
 }else await tap('去孵化初始蛋');
 assert.equal(e.api.mode,'incubator');
 assert.equal(e.api.state.eggs[0].startedAt,null);
 await tap('孵化');await tap('再想想');assert.equal(e.api.state.eggs[0].startedAt,null);
 await tap('孵化');await tap('确定');e.advance(5000);await tap('取回');
 assert.equal(e.saved.inventory.spirits.length,1);assert.equal(e.saved.coins,3000);
 return {e,tap};
}

test('试炼场领蛋 · 领完直接去托盘或重新打开，孵化取回后只选中这一只，不开战或扣次数',async t=>{
 for(const path of ['direct','reopen','guide']){
  const {e,tap}=await hatchForCourse(t,path);
  const pet=e.saved.inventory.spirits[0],saved=e.saved;
  assert.equal(pet.location,'storage');assert.ok(e.label('去图鉴'));
  const writes=()=>e.requests.filter(q=>q.opts?.method==='POST').length;
  const old=e.label('带它回试炼场'),before=writes();
  await tap('带它回试炼场');old.click();await settle();
  assert.equal(e.api.mode,'trial');assert.equal(e.api.state.course.entries,0);
  assert.equal(e.label('选择闯关精灵 火精灵 LV1').getAttribute('aria-pressed'),'true');
  assert.equal(e.label('挑战第 1 关').disabled,false);
  assert.equal(writes(),before);assert.deepEqual(e.saved,saved);
  assert.equal(e.state.inventory.spirits[0].instanceId,pet.instanceId);
 }
});
test('试炼场领蛋 · 原攻略、图鉴和普通托盘仍独立可用，关闭后不保留返程',async t=>{
 const {e,tap}=await hatchForCourse(t,'basket');
 assert.equal(e.label('带它回试炼场'),undefined);
 await tap('知道了');await tap('去图鉴');assert.equal(e.api.mode,'album');
 const other=await hatchForCourse(t,'direct');
 await other.tap('去图鉴');assert.equal(other.e.api.mode,'album');
 assert.equal(other.e.label('带它回试炼场'),undefined);
});
test('试炼场领蛋 · 换站、换场、换房主、重连或精灵实例变化后，旧按钮不能带人进场',async t=>{
 for(const reason of ['server','scene','owner','epoch','instance','account']){
  const {e}=await hatchForCourse(t);
  const old=e.label('带它回试炼场'),a=e.context.BoxAPI,view=structuredClone(a.getProfile());
  if(reason==='epoch')e.context.BoxOnline.sceneEpoch++;
  if(reason==='server')view.server=20;
  if(reason==='scene')e.context.BoxScenes.current='1';
  if(reason==='owner')view.visitOwner='2000002';
  if(reason==='instance')view.inventory.spirits[0].instanceId='other';
  if(reason==='account')view.account='2000002';
  a.getProfile=()=>view;
  const n=e.requests.length;old.click();await settle();
  assert.equal(e.requests.length,n);assert.notEqual(e.api.mode,'trial');
 }
});

test('商城小书虫用独立造型点亮第十二格，带走并跟随后仍是购买的个体',async()=>{
  const pet={id:'bookworm',instanceId:'reader',xp:0,location:'storage'};
  const e=await setup({scene:'spiritRoom',server:1,inventory:{spirits:[pet],transports:[]}});
  try{
    e.context.BoxScenes={current:'spiritRoom'};e.api.openAlbum('bookworm');await settle();
    assert.equal(e.get('.album-progress').textContent,'已发现 1 / 13');
    assert.equal(e.get('.album-pages').children.length,13);
    assert.match(e.get('.album-portrait').src,/classic\/bookworm\.svg$/);
    assert.match(e.get('.album-detail').textContent,/商城精灵 · 初始形态/);
    assert.equal(e.label('进化形态'),undefined);
    e.label('在仓库查看小书虫').click();await settle();
    assert.equal(e.get('.storage-name').textContent,'小书虫');
    e.label('带走精灵').click();await settle();e.label('知道了').click();
    e.label('跟随').click();await settle();
    assert.equal(e.api.follower(e.saved).instanceId,'reader');
    assert.match(e.api.formArt(e.api.follower(e.saved)),/classic\/bookworm\.svg$/);
    e.api.openIncubator();await settle();
    assert.equal(e.get('.incubator-buy').children.length,4);
    assert.doesNotMatch(e.get('.incubator-buy').textContent,/小书虫/);
  }finally{e.api.close();e.db.close();}
});

test('从公共联谊场打开精灵背包，须本人点击跟随后才更换跟随精灵',async()=>{
  const e=await setup(),row=await e.born();
  e.api.openSpirits(undefined,{bag:true});await settle();
  assert.ok(e.get('.bag-slots'));assert.equal(e.state.spirit,null);
  e.label('跟随').click();await settle();
  assert.equal(e.state.spirit,row.id);assert.equal(e.state.spiritInstance,row.instanceId);
});

test('小绿芽在图鉴最后一格，含两种进化造型，四个普通蛋和老精灵蛋入口不变',async()=>{
 const pet={id:'sprout',instanceId:'seedling',xp:400,level:5,evolution:1,appearance:2,location:'bag'};
 const e=await setup({scene:'spiritRoom',server:1,spirit:'sprout',spiritInstance:'seedling',inventory:{spirits:[pet],transports:[]}});
 try{
   e.context.BoxScenes={current:'spiritRoom'};e.api.openAlbum('sprout');await settle();
   assert.equal(e.get('.album-progress').textContent,'已发现 1 / 13');
   assert.equal(e.get('.album-evolved').textContent,'已进化 1 / 5');
   assert.equal(e.get('.album-pages').children.length,13);
   assert.match(e.get('.album-portrait').src,/evolution\/sprout\.svg$/);
   e.label('进化形态').click();
   assert.match(e.get('.album-portrait').src,/evolution\/canopy\.svg$/);
   e.label('第二形象').click();
   assert.match(e.get('.album-portrait').src,/evolution\/lotus\.svg$/);
   assert.match(e.api.formArt(e.api.follower(e.saved)),/evolution\/lotus\.svg$/);
   e.api.openIncubator();await settle();
   assert.equal(e.get('.incubator-buy').children.length,4);
   assert.doesNotMatch(e.get('.incubator-buy').textContent,/小绿芽/);
 }finally{e.api.close();e.db.close();}
});
test('冠军礼回程 · 只从领奖台选蛋才提供回程，选蛋前可取消，普通背包不显示',async()=>{
  const e=await setup(),visits=[];
  const podium={here:()=>true,back:()=>visits.push(e.api.visible)};
  e.api.openSpirits(undefined,{podium});await settle();
  assert.equal(e.api.mode,'starter');
  const old=e.label('回领奖台');assert.ok(old);old.click();old.click();
  assert.deepEqual(visits,[false]);assert.ok(!e.api.visible);
  e.api.openSpirits();await settle();assert.ok(!e.get('.podium-return'));
  old.click();assert.deepEqual(visits,[false]);assert.equal(e.api.mode,'starter');
  assert.ok(!e.requests.some(q=>q.opts?.method==='POST'));
});

test('冠军礼回程 · 普通场景选好蛋从孵化箱回去，精灵小屋领初始蛋后可直接回去',async()=>{
  for(const scene of ['1','spiritRoom']){
    const e=await setup({scene,server:1}),returns=[];
    e.context.BoxScenes={current:scene};
    const podium={here:()=>true,back:()=>returns.push(scene)};
    e.api.openSpirits(undefined,{podium});await settle();e.label('水精灵').click();e.defer();
    const old=e.label('回领奖台');e.label('确认选择精灵').click();old.click();
    assert.deepEqual(returns,[]);assert.equal(e.api.mode,'starter');
    const write=e.requests.find(row=>row.url==='/api/spirits/egg');
    write.resolve();await settle();
    assert.equal(e.api.mode,scene==='1'?'incubator':'welcome');
    const back=e.label('回领奖台');assert.ok(back&&!back.disabled);
    old.click();assert.deepEqual(returns,[]);back.click();back.click();
    assert.deepEqual(returns,[scene]);assert.equal(e.api.visible,false);
    assert.equal(e.requests.filter(q=>q.opts?.method==='POST').length,1);
    assert.equal(e.saved.coins,3000);assert.equal(e.saved.inventory.spirits.length,0);
    e.api.openIncubator(false);assert.ok(!e.get('.podium-return'));
  }
});

test('冠军礼回程 · 离场、重开和读档完成后，原来的返回键不能关闭新面板',async()=>{
  const e=await setup({scene:'1',server:1});let here=true,calls=0;
  const podium={here:()=>here,back:()=>calls++};
  e.api.openSpirits(undefined,{podium});await settle();
  const old=e.label('回领奖台');here=false;old.click();
  assert.equal(e.api.mode,'starter');assert.equal(calls,0);
  e.api.close();here=true;e.api.openSpirits(undefined,{podium});await settle();
  old.click();assert.equal(e.api.mode,'starter');assert.equal(calls,0);
  e.label('回领奖台').click();assert.equal(calls,1);
});
test('直接在自己的精灵小屋登录也准备工具样式，失败可重试，离场后旧响应不放回按钮',async t=>{
  for(const leave of [false,true]){
    const e=await setup({scene:'spiritRoom',server:1});t.after(()=>e.db.close());
    const {context,get,api}=e,{document}=context,links=[];
    const href='local-companions.css?v=test';
    const anchor={dataset:{href},before:link=>links.push(link)};
    document.getElementById=id=>id==='companionPanelsAnchor'?anchor:null;
    context.BoxOnline={ready:false};
    nursery(e);await settle();
    assert.equal(get('.spirit-room-basket'),null);
    assert.deepEqual(links.map(l=>l.href),[href]);
    links[0].onerror();await settle();
    const retry=get('.nursery-retry');assert.ok(retry&&!retry.disabled);
    retry.click();retry.click();await settle();
    assert.equal(links.length,2);assert.equal(links[1].href,href+'&attempt=1');assert.ok(retry.disabled);
    if(leave){
      context.BoxScenes.current='1';api.sceneChanged();
      assert.equal(get('.nursery-retry'),null);
    }
    links[1].onload();await settle();
    assert.equal(get('.nursery-retry'),null);
    if(leave){
      assert.equal(get('#spiritRoomTools'),null);
      context.BoxScenes.current='spiritRoom';
      e.listeners['box:scenechanged']({detail:{id:'spiritRoom'}});await settle();
    }
    assert.ok(get('#spiritRoomTools'));assert.ok(get('.spirit-room-basket'));
    assert.equal(links.length,2);
    assert.equal(e.requests.some(r=>r.opts?.method==='POST'),false);
  }
});
test('首次弹窗共用样式，超时重试能摆脱挂起请求，关闭后不抢焦点',async t=>{
  const e=await setup();t.after(()=>e.db.close());
  const {context,get,api}=e,{document}=context;
  const links=[],timers=new Set(),href='local-companions.css?v=test';
  const anchor={dataset:{href},before:link=>links.push(link)};
  document.getElementById=id=>id==='companionPanelsAnchor'?anchor:null;
  const proto=Object.getPrototypeOf(document.body);
  proto.contains=function(node){return node===this||!!node?.parentNode&&this.contains(node.parentNode);};
  context.setTimeout=(fn,ms)=>{assert.equal(ms,15000);timers.add(fn);return fn;};
  context.clearTimeout=id=>timers.delete(id);
  api.openSpirits();await settle();
  assert.equal(get('.companion-panel').inert,true);
  assert.equal(get('.companion-retry').hidden,true);
  api.close();api.openSpirits();await settle();
  assert.deepEqual(links.map(l=>l.href),[href]);assert.equal(timers.size,1);
  [...timers][0]();await settle();
  assert.equal(links[0].onload,null);assert.equal(timers.size,0);
  assert.equal(get('.companion-retry').hidden,false);
  get('.companion-retry').click();await settle();
  assert.deepEqual(links.map(l=>l.href),[href,href+'&attempt=1']);
  assert.equal(anchor.dataset.href,href);
  links[1].onerror();await settle();
  assert.equal(get('.companion-panel').inert,true);
  get('.companion-retry').click();api.close();document.body.focus();
  links[2].onload();await settle();
  assert.equal(timers.size,0);assert.equal(document.activeElement,document.body);
  assert.equal(get('#companionLayer'),null);
  api.openSpirits();await settle();
  assert.equal(links.length,3);assert.equal(get('.companion-pending-box'),null);
  assert.notEqual(get('.companion-panel').inert,true);
  api.close();
});
