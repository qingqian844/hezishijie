const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {setup,settle,clone,avatar,preparedFighter,preparation,packet,active,pending,fighters}=require('./helpers/yinwei-duel-client-fixture.cjs');
const {canonical,packet:privatePacket}=require('./helpers/auth-kunta-fixture.cjs');
const a='1234567',b='7654321',c='7777777';
const all=(e,selector)=>Array.from(e.document.body.querySelectorAll(selector));
const posts=e=>e.requests.filter(request=>request.options?.method==='POST');
const cells=e=>all(e,'.yd-inventory-item');
const ids=e=>cells(e).map(cell=>cell.dataset.instanceId);
const grid=e=>{const value=e.get('.yd-inventory-grid');assert.ok(value);assert.equal(value.children.length,12);return value;};
const flush=async()=>{await settle();await settle();};
function environment(options={}){
  const e=setup(options),reads=[];
  e.api.init({...e.options,embedded:true,getInventory:()=>new Promise((resolve,reject)=>reads.push({resolve,reject}))});
  return Object.assign(e,{inventoryReads:reads});
}
function publicPerson(dto,name){return preparedFighter({account:dto.account,name,avatar:clone(avatar),combat:clone(dto.combat),attribute:dto.attribute,slots:dto.slots.map(({index,unlocked,unlockLevel})=>({index,unlocked,unlockLevel,item:clone(dto.combat.equipment.auxiliary[index])}))});}
async function preview({account=a,revision=1,current=null,...extra}={}){
  const own=await canonical({account}),other=await canonical({account:account===a?b:a}),me=publicPerson(own,'当前本人'),peer=publicPerson(other,'当前好友');
  return packet(current,{account,revision,preview:preparation(me),opponents:[{account:peer.account,name:peer.name,avatar:peer.avatar,available:true,preparation:peer}],...extra});
}
async function open(e,options={}){const account=e.profile.account;await e.load(await preview({account}),{target:account===a?b:a,combatMode:'kunta',...options});enterPreparation(e);assert.equal(e.inventoryReads.length,1);return e;}
async function deliver(e,dto,index=e.inventoryReads.length-1,extra={}){const value=privatePacket(dto,extra);assert.equal(Object.hasOwn(value,'profile'),Object.hasOwn(extra,'profile'));e.inventoryReads[index].resolve(value);await flush();return value;}
async function refresh(e,value){const task=e.api.refresh();e.ack(e.requests.at(-1),value);await task;await flush();}
function noWrite(e){assert.equal(posts(e).length,0);assert.equal(e.entered,0);assert.equal(e.keyListenerCount,0);assert.equal(e.profile.coins,2718);}

async function actualBoot(search){
  const source=fs.readFileSync(path.join(__dirname,'../public/legacy/canvas/yinwei/yinwei.js'),'utf8'),start=source.indexOf('async function boot() {'),end=source.indexOf("if (document.readyState === 'loading')",start);assert.ok(start>=0&&end>start);
  const requests=[],opened=[],profile={account:a,server:1,scene:'meditationRoom'},data=privatePacket(await canonical()),host={BoxAPI:{getProfile:()=>profile,request:(url,options)=>{requests.push({url,options});return Promise.resolve(data);}}};let config;
  const window={location:{search,origin:'http://localhost:3210'},parent:host,BoxAPI:{requireSession:async()=>profile},BoxYinweiDuels:{init:value=>config=value,open:value=>opened.push(value)}};
  const forbidden=()=>{throw Error('Authority boot must not enter local demonstration or send an action');},context={window,URLSearchParams,bind(){},$(){return {classList:{add(){}}};},Views:{current:'uninitialized',startGuide:forbidden,go:forbidden},Store:{load:forbidden},BoxSave:{status:forbidden},Tutorial:{cancel:forbidden},Battle:{stop:forbidden,asset:forbidden},Render:{to:forbidden}};
  vm.runInNewContext(source.slice(start,end)+'\nthis.runBoot=boot;',context);await context.runBoot();return {requests,opened,config,profile,data,context};
}

test('actual authority boot wires the own Cookie inventory GET without adopting profiles or performing an automatic POST',async()=>{
  const e=await actualBoot('?view=duels&combatMode=kunta&target='+b);assert.equal(e.requests.length,0);assert.equal(e.opened.length,1);assert.deepEqual(clone(e.opened[0]),{combatMode:'kunta',target:b});assert.equal(e.config.embedded,true);assert.equal(e.config.getProfile(),e.profile);assert.equal(e.context.Views.current,'prepare');
  assert.equal(await e.config.getInventory(),e.data);assert.deepEqual(clone(e.requests),[{url:'/api/kunta',options:{adoptProfile:false}}]);assert.equal(Object.hasOwn(e.data,'profile'),false);assert.equal(e.data.kunta.account,a);assert.ok(!e.requests.some(request=>request.options?.method==='POST'));
});

test('actual boot accepts only bounded numeric target parameters while unsafe or missing targets remain readonly',async()=>{
  for(const search of ['?view=duels&target=not-an-account','?view=duels&target=1234567890','?view=duels&target=%3Cscript%3E','?view=duels&target=7654321%26action%3Dinvite','?view=duels']){const e=await actualBoot(search);assert.equal(e.opened.length,1);assert.equal(e.opened[0].target,undefined);assert.equal(e.opened[0].combatMode,'standard');assert.equal(e.requests.length,0);}
});

test('the actual Cookie GET envelope without profile loads only the canonical self private bag',async()=>{
  const e=environment(),own=await canonical(),other=await canonical({account:b}),dto=await preview(),before=clone(own),profile=clone(e.profile);
  // A peer preview may contain surplus data. It must never become the owned bag.
  dto.yinweiDuels.opponents[0].preparation.bag=other.bag.map(item=>({...item,instanceId:'peer-secret-'+item.instanceId}));
  await e.load(dto,{target:b,combatMode:'kunta'});enterPreparation(e);assert.equal(e.inventoryReads.length,1);const delivered=await deliver(e,own);
  assert.ok(e.context.BoxKuntaCard.validate(own));assert.deepEqual(ids(e),own.bag.filter(item=>item.type==='talisman').map(item=>item.instanceId));assert.ok(ids(e).length>0,'Real no-profile envelope must populate the bag');
  assert.equal(e.get('.yd-inventory-retry'),null);assert.equal(e.get('.yd-friends'),null);assert.equal(e.get('.yd-mode'),null);assert.equal(e.get('.yd-refresh'),null);
  assert.equal(e.get('#yinweiDuelPanel').classList.contains('yd-source-preparation'),true);assert.equal(e.get('#yinweiDuelPanel').classList.contains('yd-source-embedded'),true);assert.equal(e.get('.yd-close').hidden,true);
  assert.ok(!all(e,'button').some(cell=>String(cell.dataset.instanceId).startsWith('peer-secret-')));assert.deepEqual(own,before);assert.deepEqual(delivered.kunta,before);assert.deepEqual(e.profile,profile);grid(e);noWrite(e);e.api.close();
});

test('five readonly tabs filter actual owned types, retain empty unavailable categories and show actual item detail',async()=>{
  const e=environment(),own=await canonical(),before=clone(own);await open(e);await deliver(e,own);
  assert.deepEqual(all(e,'.yd-inventory-tab').map(tab=>[tab.getAttribute('role'),tab.getAttribute('aria-label')]),['法宝','武器','面具','法具','材料'].map(name=>['tab',name]));
  assert.equal(e.get('.yd-inventory-tabs').getAttribute('role'),'tablist');assert.equal(grid(e).getAttribute('role'),'tabpanel');
  for(const [label,type]of [['法宝','talisman'],['武器','weapon'],['面具','mask'],['法具','auxiliary'],['材料','material']]){
    e.button(label).click();assert.equal(e.button(label).getAttribute('aria-selected'),'true');grid(e);assert.deepEqual(ids(e),own.bag.filter(item=>item.type===type).map(item=>item.instanceId));
    if(cells(e).length){const item=own.bag.find(item=>item.instanceId===ids(e)[0]),old=cells(e)[0];assert.equal(old.querySelector('img').alt,item.name);old.click();assert.equal(old.isConnected,false);assert.equal(e.get('.yd-inventory-detail').textContent,item.name+' · Lv'+item.levelReq);assert.equal(cells(e)[0].getAttribute('aria-pressed'),'true');const panel=e.get('.yd-panel');old.click();assert.equal(e.get('.yd-panel'),panel);assert.equal(cells(e)[0].getAttribute('aria-pressed'),'true');cells(e)[0].click();assert.equal(e.get('.yd-inventory-detail'),null);}
    else assert.ok(grid(e).children.every(cell=>cell.getAttribute('aria-label')==='空物品格'));
    noWrite(e);
  }
  assert.equal(e.inventoryReads.length,1);assert.deepEqual(own,before);e.api.close();
});

test('the actual bag pages twelve items without copying peer slots or losing readonly selection guards',async()=>{
  const rows=Array.from({length:14},(_,index)=>({account:a,instance_id:'private-page-weapon-'+index,item_id:index%2?'local:bamboo':'local:wood',acquired_receipt_id:'private-page-receipt-'+index}));
  const own=await canonical({rows,loadout:{weapon:rows[0].instance_id,talisman:null,auxiliary:Array(12).fill(null)}}),e=environment();await open(e);await deliver(e,own);e.button('武器').click();
  assert.deepEqual(ids(e),rows.slice(0,12).map(row=>row.instance_id));assert.equal(e.button('上一页装备').disabled,true);assert.equal(e.button('下一页装备').disabled,false);
  const oldNext=e.button('下一页装备'),oldItem=cells(e)[0],oldTab=e.button('法具');oldNext.click();assert.deepEqual(ids(e),rows.slice(12).map(row=>row.instance_id));assert.equal(e.button('下一页装备').disabled,true);grid(e);
  const panel=e.get('.yd-panel');oldNext.click();oldItem.click();oldTab.click();assert.equal(e.get('.yd-panel'),panel);assert.deepEqual(ids(e),rows.slice(12).map(row=>row.instance_id));
  e.button('上一页装备').click();assert.deepEqual(ids(e),rows.slice(0,12).map(row=>row.instance_id));e.button('法宝').click();assert.equal(cells(e).length,0);assert.equal(e.get('.yd-inventory-pages'),null);e.button('武器').click();assert.deepEqual(ids(e),rows.slice(0,12).map(row=>row.instance_id));noWrite(e);e.api.close();
});

test('the optional inventory callback preserves compatibility and an unregistered self never copies the peer bag',async()=>{
  const absent=setup();await absent.load(await preview(),{target:b,combatMode:'kunta'});enterPreparation(absent);assert.equal(cells(absent).length,0);grid(absent);noWrite(absent);absent.api.close();
  const e=environment();await open(e);await deliver(e,null);for(const label of ['法宝','武器','面具','法具','材料']){e.button(label).click();assert.equal(cells(e).length,0);grid(e);}assert.equal(e.get('.yd-inventory-retry'),null);noWrite(e);e.api.close();
});

test('inventory is read once per opening; ordinary duel refresh and tab clicks cannot poll or write equipment',async()=>{
  const e=environment();await open(e);await deliver(e,await canonical());for(let revision=2;revision<5;revision++)await refresh(e,await preview({revision}));for(const label of ['武器','法具','面具','法宝'])e.button(label).click();
  assert.equal(e.inventoryReads.length,1);assert.ok(cells(e).length);noWrite(e);e.api.close();assert.equal(e.timerCount,0);
});

test('a failed private read permits only an explicit bounded retry and recovers the actual no-profile envelope',async()=>{
  const e=environment();await open(e);e.inventoryReads[0].reject(Error('私有读取暂不可用'));await flush();const retry=e.button('重新读取装备背包');assert.ok(retry);assert.equal(cells(e).length,0);
  await refresh(e,await preview({revision:2}));assert.equal(e.inventoryReads.length,1);const liveRetry=e.button('重新读取装备背包');liveRetry.click();liveRetry.click();await flush();assert.equal(e.inventoryReads.length,2,'Only one private retry may be inflight');
  await deliver(e,await canonical());assert.ok(cells(e).length);assert.equal(e.get('.yd-inventory-retry'),null);retry.click();liveRetry.click();await flush();assert.equal(e.inventoryReads.length,2);noWrite(e);e.api.close();
});

test('nonself, missing-private-bag and invalid canonical replies cannot populate owned items',async()=>{
  const invalid=[{kunta:await canonical({account:b})},{kunta:{...await canonical(),bag:undefined}},{kunta:{...await canonical(),revision:-1}},{kunta:{...await canonical(),stats:null}},{}];
  for(const value of invalid){const e=environment();await open(e);e.inventoryReads[0].resolve(value);await flush();assert.equal(cells(e).length,0);assert.ok(e.button('重新读取装备背包'));for(const label of ['武器','法具','材料']){e.button(label).click();assert.equal(cells(e).length,0);}noWrite(e);e.api.close();}
});

test('if an optional profile accompanies a private reply, every identity and location field must match',async()=>{
  const own=await canonical();for(const patch of [{account:b},{server:2},{scene:'midao'}]){const e=environment();await open(e);await deliver(e,own,0,{profile:{account:a,server:1,scene:'meditationRoom',...patch}});assert.equal(cells(e).length,0);assert.ok(e.button('重新读取装备背包'));noWrite(e);e.api.close();}
  const e=environment();await open(e);await deliver(e,own,0,{profile:{account:a,server:1,scene:'meditationRoom'}});assert.ok(cells(e).length);noWrite(e);e.api.close();
});

test('close, logout, pagehide and notified account/server/scene changes discard a late private response',async()=>{
  const own=await canonical();for(const leave of [e=>e.api.close(),e=>e.emit('box:logout'),e=>e.parent.emit('pagehide'),e=>e.emit('box:scenechanged',{id:'midao'}),e=>e.update({account:b}),e=>e.update({server:2}),e=>e.update({scene:'midao'})]){
    const e=environment();await open(e);const staleTab=e.button('武器');leave(e);await deliver(e,own);staleTab.click();assert.equal(e.api.visible,false);assert.equal(e.get('#yinweiDuelPanel'),null);assert.equal(cells(e).length,0);assert.equal(e.timerCount,0);noWrite(e);
  }
});

test('even silent account/server/scene drift rejects a late private response and detached controls',async()=>{
  const own=await canonical();for(const patch of [{account:b},{server:2},{scene:'midao'}]){const e=environment();await open(e);const staleTab=e.button('武器');e.update(patch,{emit:false});await deliver(e,own);staleTab.click();assert.equal(cells(e).length,0);assert.equal(e.get('.yd-inventory-detail'),null);noWrite(e);e.api.close();assert.equal(e.timerCount,0);}
});

test('a rejected old private task after account replacement cannot clear or redraw the new account inventory',async()=>{
  const e=environment();await open(e);const old=e.inventoryReads[0];e.api.close();e.update({account:b,name:'另一个真实本人'},{emit:false});await e.load(await preview({account:b}),{target:a,combatMode:'kunta'});enterPreparation(e);assert.equal(e.inventoryReads.length,2);
  const rows=[{account:b,instance_id:'second-account-private-weapon',item_id:'local:wood',acquired_receipt_id:'second-account-receipt'}],own=await canonical({account:b,rows,loadout:{weapon:rows[0].instance_id,talisman:null,auxiliary:Array(12).fill(null)}});await deliver(e,own,1);e.button('武器').click();assert.deepEqual(ids(e),[rows[0].instance_id]);const panel=e.get('.yd-panel');old.reject(Error('旧账号迟回包'));await flush();assert.equal(e.get('.yd-panel'),panel);assert.deepEqual(ids(e),[rows[0].instance_id]);assert.equal(e.get('.yd-inventory-retry'),null);noWrite(e);e.api.close();
});

test('late old success cannot replace a new same-account opening or its in-flight private read',async()=>{
  const e=environment(),oldDto=await canonical();await open(e);e.api.close();await e.load(await preview({revision:2}),{target:b,combatMode:'kunta'});enterPreparation(e);assert.equal(e.inventoryReads.length,2);
  await deliver(e,oldDto,0);assert.equal(cells(e).length,0);const fresh=await canonical({rows:[],revision:10,loadout:{weapon:null,talisman:null,auxiliary:Array(12).fill(null)}});await deliver(e,fresh,1);assert.equal(cells(e).length,0);assert.equal(e.get('.yd-inventory-retry'),null);assert.equal(e.inventoryReads.length,2);noWrite(e);e.api.close();
});

test('a duel read failure invalidates the old bag task and retry rereads the self bag instead of remaining empty',async()=>{
  const e=environment(),own=await canonical();await open(e);const task=e.api.refresh();e.requests.at(-1).reject(Error('真实连接失败'));await task;await flush();assert.ok(e.button('重新读取挑战状态'));
  const recovery=e.button('重新读取挑战状态');recovery.click();await flush();e.ack(e.requests.at(-1),await preview({revision:2}));await flush();assert.equal(e.inventoryReads.length,2,'Successful duel retry must launch a fresh private read');
  await deliver(e,own,0);assert.equal(cells(e).length,0,'Invalidated first private read must stay stale');await deliver(e,own,1);assert.ok(cells(e).length);assert.equal(e.get('.yd-inventory-retry'),null);assert.equal(e.inventoryReads.length,2);noWrite(e);e.api.close();
});

test('a late self inventory read during accepted countdown cannot overwrite frozen fighters or restart server time',async()=>{
  const incoming=pending({combatMode:'kunta',challenger:{account:b,name:'好友'},recipient:{account:a,name:'本人'}}),e=environment({deferAssets:true});
  await e.load(await preview({current:incoming}),{combatMode:'kunta'});assert.equal(posts(e).length,0);e.button('接受好友挑战').click();const action=posts(e)[0];assert.deepEqual(Object.keys(clone(action.options.body)).sort(),['action','duelId','requestId']);
  const frozen=active({combatMode:'kunta',challenger:incoming.challenger,recipient:incoming.recipient,phase:'countdown',startsAt:102700,fighters:fighters().map(fighter=>({...fighter,maxHp:123,hp:123}))}),before=clone(frozen);
  e.ack(action,await preview({current:frozen,revision:2}));await flush();e.advance(1800);await deliver(e,await canonical());assert.equal(posts(e).length,1);assert.equal(e.entered,0);assert.equal(e.get('.yd-preparation').dataset.frozen,'true');assert.deepEqual(frozen,before);
  e.assets[0].resolve();await flush();assert.equal(e.get('#battle-countdown').textContent,'1');assert.equal(e.get('#bt-me-num').textContent,'123 体力');assert.equal(e.get('#bt-en-num').textContent,'123 体力');assert.equal(posts(e).length,1);e.api.close();
});

const preparationSources={board:'assets/preparation-board-v1.png',fight:'assets/episode2/preparation-r31/battle-button-v1.png',lock:'assets/tutorial-icons-v1.png',inventory:'assets/episode2/preparation-source-r32/inventory-frame-v1.png',portrait:'assets/episode2/preparation-source-r32/portrait-frame-v1.png',tools:'assets/episode2/preparation-source-r32/inventory-tools-v1.png'};
const imageSelectors={board:'.yd-preparation-art',fight:'.yd-fight-art',inventory:'.yd-inventory-frame',tools:'.yd-inventory-tools-art'};
const readyClasses={board:'yd-board-ready',lock:'yd-lock-art-ready',inventory:'yd-inventory-art-ready',portrait:'yd-portrait-art-ready'};
function assertReady(e,key,expected){if(readyClasses[key])assert.equal(e.get('.yd-panel').classList.contains(readyClasses[key]),expected,key);if(imageSelectors[key])assert.equal(!!e.get(imageSelectors[key]),expected,key);if(key==='fight')assert.equal(e.get('.yd-fight').classList.contains('yd-fight-art-ready'),expected);}

test('all six actual preparation assets gate readiness and warm reopening never creates another preload or action',async()=>{
  const e=environment({deferPreparationArt:true}),own=await canonical();await open(e);await deliver(e,own);assert.deepEqual(e.images.map(image=>image.src).sort(),Object.values(preparationSources).sort());for(const key of Object.keys(preparationSources))assertReady(e,key,false);
  for(const image of e.images)image.load();await flush();for(const key of Object.keys(preparationSources))assertReady(e,key,true);assert.equal(e.get('.yd-inventory-tools').getAttribute('aria-hidden'),'true');assert.equal(e.get('.yd-inventory-tools').querySelectorAll('button').length,0);assert.equal(e.get('.yd-inventory-tabs').children.length,5);assert.ok(cells(e).length);noWrite(e);
  e.api.close();await e.load(await preview({revision:2}),{target:b,combatMode:'kunta'});enterPreparation(e);await deliver(e,own,1);assert.equal(e.images.length,6);for(const key of Object.keys(preparationSources))assertReady(e,key,true);assert.equal(e.inventoryReads.length,2);noWrite(e);e.api.close();
});

test('each failed or zero-size source-art preload leaves truthful text, private items and usable fight without automatic retry',async()=>{
  const own=await canonical();for(const key of Object.keys(preparationSources))for(const finish of [image=>image.error(),image=>image.load(0,64)]){
    const e=environment({deferPreparationArt:true});await open(e);await deliver(e,own);const privateBefore=clone(own);for(const image of e.images){if(image.src===preparationSources[key])finish(image);else image.load();}await flush();assert.equal(e.images.length,6);assertReady(e,key,false);for(const other of Object.keys(preparationSources).filter(name=>name!==key))assertReady(e,other,true);
    assert.equal(e.get('.yd-side-me').dataset.account,a);assert.equal(e.get('.yd-side-en').dataset.account,b);assert.equal(e.get('.yd-side-me').querySelectorAll('.yd-preparation-slot').length,12);assert.equal(e.get('.yd-side-en').querySelectorAll('.yd-preparation-slot').length,12);assert.equal(e.button('发起好友挑战').disabled,false);assert.deepEqual(ids(e),own.bag.filter(item=>item.type==='talisman').map(item=>item.instanceId));grid(e);assert.deepEqual(own,privateBefore);assert.equal(e.inventoryReads.length,1);noWrite(e);e.api.close();
  }
});

test('an actual inventory-frame or decorative-toolbar image error after successful preload preserves private selection and fight',async()=>{
  const own=await canonical();for(const key of ['inventory','tools']){const e=environment({deferPreparationArt:false});await open(e);await deliver(e,own);e.button('武器').click();cells(e)[0].click();const selected=ids(e),detail=e.get('.yd-inventory-detail').textContent,image=e.get(imageSelectors[key]),count=e.images.length;assert.ok(image?.isConnected);image.emit('error');await flush();assertReady(e,key,false);assert.deepEqual(ids(e),selected);assert.equal(e.get('.yd-inventory-detail').textContent,detail);assert.equal(cells(e)[0].getAttribute('aria-pressed'),'true');assert.equal(e.button('发起好友挑战').disabled,false);assert.equal(e.images.length,count);assert.equal(e.inventoryReads.length,1);noWrite(e);
    const board=e.get('.yd-preparation');image.emit('error');await flush();assert.equal(e.get('.yd-preparation'),board,'The disconnected failed image cannot redraw the fallback');assert.equal(e.images.length,count);noWrite(e);e.api.close();}
});

test('old inventory and toolbar DOM errors cannot redraw a refreshed, replacement-account or departed preparation',async()=>{
  for(const replace of ['refresh','account','scene','close']){const e=environment({deferPreparationArt:false});await open(e);await deliver(e,await canonical());const images=[e.get('.yd-inventory-frame'),e.get('.yd-inventory-tools-art')];assert.ok(images.every(image=>image?.isConnected));
    if(replace==='refresh')await refresh(e,await preview({revision:2}));else if(replace==='account'){e.api.close();e.update({account:b,name:'另一个本人'},{emit:false});await e.load(await preview({account:b}),{target:a,combatMode:'kunta'});enterPreparation(e);await deliver(e,await canonical({account:b}),1);}else if(replace==='scene')e.update({scene:'midao'});else e.api.close();
    const board=e.get('.yd-preparation'),requests=e.requests.length,draws=e.draws.length;assert.ok(images.every(image=>!image.isConnected));for(const image of images)image.emit('error');await flush();assert.equal(e.get('.yd-preparation'),board);assert.equal(e.requests.length,requests);assert.equal(e.draws.length,draws);if(board){assertReady(e,'inventory',true);assertReady(e,'tools',true);}else{assert.equal(e.api.visible,false);assert.equal(e.timerCount,0);}noWrite(e);e.api.close();
  }
});

test('new inventory and toolbar display failures do not postpone the accepted server countdown or grant early inputs',async()=>{
  const e=environment({deferPreparationArt:false,deferAssets:true}),current=active({phase:'countdown',startsAt:102700}),before=clone(current);await e.load(packet(current));await deliver(e,await canonical());assert.equal(e.entered,0);e.advance(1800);e.get('.yd-inventory-frame').emit('error');e.get('.yd-inventory-tools-art').emit('error');await flush();assertReady(e,'inventory',false);assertReady(e,'tools',false);assert.equal(posts(e).length,0);assert.equal(e.entered,0);assert.deepEqual(current,before);
  e.assets[0].resolve();await flush();assert.equal(e.entered,1);assert.equal(e.get('#battle-countdown').textContent,'1');assert.equal(posts(e).length,0);e.advance(1100);await flush();assert.equal(posts(e).length,0,'Elapsed countdown alone never authorizes input');assert.equal(e.get('#battle-countdown').classList.contains('hidden'),false);e.api.close();
});

function enterPreparation(e){
  assert.equal(e.get('.yd-preparation'),null);
  const start=e.button('进入战前准备');
  assert.ok(start);
  start.click();
  assert.ok(e.get('.yd-preparation'));
}
