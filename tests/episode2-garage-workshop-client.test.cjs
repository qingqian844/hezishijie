const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createGarageWorkshopHarness,settle}=require('./helpers/garage-workshop-client-harness.cjs');
const copy=value=>JSON.parse(JSON.stringify(value));
async function fixture(t,{starter=true}={}){
 const {createStore}=await import('../server/store.mjs');let time=Date.parse("2033-06-01T03:33:20Z"),drift=0,number=9700000,hold='',transform=null,rejectNext=false;
 const presence=new Map(),calls=[],harnesses=[];
 const store=createStore({filename:':memory:',now:()=>time,accountNumber:()=>String(++number),getLiveActor:account=>presence.get(account),getPresence:account=>presence.get(account)||{online:false,authenticated:false}});
 const a=store.createUser({name:'研发市场甲',passwordHash:'scrypt$isolated-workshop-client'}).account,b=store.createUser({name:'研发市场乙',passwordHash:'scrypt$isolated-workshop-client'}).account;
 const friend=store.requestFriend(a,b).request;store.respondFriend(b,friend.id,'accept');const own=starter?store.garageAction(a,{action:'claimStarter'}).garage.cars[0].instanceId:null,opponent=store.garageAction(b,{action:'claimStarter'}).garage.cars[0].instanceId;
 function room(account,owner=account,scene='garage',server=1){store.savePosition(account,{scene,server,visitOwner:owner});presence.set(account,{online:true,authenticated:true,owner,scene,server});}room(a);room(b);
 function request(url,options,account){
  const row={url,options:copy({...options,signal:undefined}),account};calls.push(row);try{if(rejectNext&&url.startsWith('/api/garage/workshop')){rejectNext=false;throw Error('本次连接失败');}const parsed=new URL(url,'http://fixture');row.result=copy(parsed.pathname==='/api/garage'?store.getGarage(account,parsed.searchParams.get('owner')||account):parsed.pathname==='/api/garage/pk'?store.getGaragePk(account):parsed.pathname==='/api/garage/action'?store.garageAction(account,copy(options.body),{sessionId:'client'}):parsed.pathname==='/api/garage/workshop'?store.getGarageWorkshop(account):parsed.pathname==='/api/garage/workshop/catalog'?store.garageWorkshopCatalog():store.garageWorkshopAction(account,copy(options.body),{sessionId:'client'}));if(transform&&url.startsWith('/api/garage/workshop')){row.result=transform(row.result);transform=null;}}catch(error){row.error=error;}
  if(url.startsWith('/api/garage/workshop')&&(hold==='all'||hold===(options.method||'GET')))return new Promise((resolve,reject)=>{row.deliver=async()=>{row.error?reject(row.error):resolve(row.result);await settle();};});return row.error?Promise.reject(row.error):Promise.resolve(row.result);
 }
 const e=createGarageWorkshopHarness({profile:store.getProfile(a),request,owner:a,now:()=>time+drift,advance:ms=>time+=ms});harnesses.push(e);
 t.after(()=>{for(const h of harnesses)h.dispatch('pagehide');store.close();});
 const writes=()=>calls.filter(row=>row.url==='/api/garage/workshop/action');
 async function researchEntry(){e.garage.openCars();await settle();assert.equal(e.button('研发').disabled,false);e.button('研发').click();await settle();}
 async function start(){await researchEntry();e.button('开始研发').click();await settle();return e.api.state.activeResearch;}
 async function marketEntry(){e.garage.open();await settle();e.button('车库市场').click();await settle();}
 function choose(id){const tile=e.context.document.body.querySelectorAll('.garage-workshop-offer').find(el=>el.dataset.offerId===id);assert.ok(tile);tile.click();}
 async function buy(id='local-wrench',quantity=1){choose(id);e.setQuantity(quantity);e.button('购买').click();assert.ok(e.get('.garage-workshop-confirmation'));e.button('确认购买').click();await settle();return store.getGarageWorkshop(a).workshop.marketPurchases[0];}
 return {store,a,b,e,own,opponent,calls,writes,researchEntry,start,marketEntry,choose,buy,room,hold:value=>hold=value,transform:fn=>transform=fn,reject:()=>rejectNext=true,now:()=>time,advance:ms=>time+=ms,clientAdvance:ms=>drift+=ms,resetClientClock:()=>drift=0};
}

test('actual own car list and detail enable research, retain only real local recipe and preserve original car appearance',async t=>{
 const f=await fixture(t);await f.researchEntry();assert.equal(f.e.api.visible,true);assert.equal(f.e.garage.visible,false);assert.match(f.e.get('.garage-workshop-cost').textContent,/30 扳手 \/ 500 能量/);assert.match(f.e.get('.garage-workshop-duration').textContent,/60 秒/);assert.equal(f.e.get('.garage-workshop-research-car').src,'/legacy/UI/garage/native-reference/apple-car-v1.png');assert.equal(f.writes().length,0);assert.equal(f.e.api.state.researchHistory.length,0);
 f.e.api.close();f.e.garage.open();await settle();f.e.garage.openCarDetails(f.own);assert.equal(f.e.get('.garage-car-detail-research').disabled,false);f.e.get('.garage-car-detail-research').click();await settle();assert.equal(f.e.api.mode,'research');assert.equal(f.writes().length,0);
});

test('real start spends exact resources once, countdown cannot produce a car, and manual collect adds one actual instance with XP0',async t=>{
 const f=await fixture(t),before=copy(f.store.getGarage(f.a).garage),wallet=copy(f.store.getProfile(f.a));const job=await f.start();assert.equal(job.status,'active');assert.equal(f.writes().length,1);assert.deepEqual(Object.keys(f.writes()[0].options.body).sort(),['action','requestId','expectedVersion','recipeId'].sort());assert.equal(f.writes()[0].options.adoptProfile,false);assert.equal(f.writes()[0].account,f.a);assert.equal(f.writes()[0].options.body.recipeId,'local-apple-car');
 const started=f.store.getGarage(f.a).garage;assert.equal(started.wrenches,before.wrenches-30);assert.equal(started.energy,before.energy-500);assert.equal(started.cars.length,before.cars.length);assert.equal(f.e.button('收取赛车').disabled,true);assert.match(f.e.get('.garage-workshop-countdown').textContent,/60 秒/);
 f.advance(59000);f.e.advance(0);assert.match(f.e.get('.garage-workshop-countdown').textContent,/1 秒/);assert.equal(f.e.button('收取赛车').disabled,true);f.advance(1000);f.e.advance(0);assert.equal(f.e.button('收取赛车').disabled,false);assert.equal(f.store.getGarage(f.a).garage.cars.length,before.cars.length,'timer has no output side effect');const finish=f.e.button('收取赛车');finish.click();finish.click();await settle();
 const final=f.store.getGarageWorkshop(f.a);assert.equal(final.workshop.activeResearch,null);assert.equal(final.workshop.researchHistory.length,1);assert.equal(final.garage.cars.length,before.cars.length+1);const car=final.garage.cars.find(row=>row.instanceId!==f.own);assert.ok(car);assert.equal(car.sourceCarId,'41000001');assert.equal(car.xp,0);assert.equal(car.researchJobId,job.jobId);assert.equal(final.garage.xp,before.xp);assert.equal(final.profile.coins,wallet.coins);assert.deepEqual(final.profile.inventory,wallet.inventory);assert.equal(f.writes().length,2);assert.equal(f.e.get('.garage-workshop-research-completed').dataset.instanceId,car.instanceId);
 f.e.button('返回我的赛车').click();await settle();assert.equal(f.e.api.visible,false);assert.equal(f.e.garage.state.cars.length,2);
});

test('client-only clock jump may enable collect but real server rejects early without manufacturing completion',async t=>{
 const f=await fixture(t),job=await f.start();f.clientAdvance(60000);f.e.advance(0);assert.equal(f.e.button('收取赛车').disabled,false);f.e.button('收取赛车').click();await settle();assert.match(f.e.get('.garage-workshop-status').textContent,/还没有完成/);assert.equal(f.store.getGarage(f.a).garage.cars.length,1);assert.equal(f.store.getGarageWorkshop(f.a).workshop.activeResearch.jobId,job.jobId);assert.equal(f.e.get('.garage-workshop-research-completed'),null);f.resetClientClock();f.advance(60000);await f.e.api.refresh();f.e.button('收取赛车').click();await settle();assert.equal(f.store.getGarage(f.a).garage.cars.length,2);
});

test('real market opening records no purchase or debit; quote and cancel never POST a buy until explicit confirmation',async t=>{
 const f=await fixture(t),before=copy(f.store.getGarage(f.a).garage),coins=f.store.getProfile(f.a).coins;await f.marketEntry();assert.equal(f.e.api.mode,'market');assert.deepEqual(f.writes().map(row=>row.options.body.action),['openMarket']);assert.ok(f.e.api.state.marketOpenReceiptId);assert.equal(f.e.api.state.marketPurchases.length,0);assert.equal(f.store.getProfile(f.a).coins,coins);assert.deepEqual(copy(f.store.getGarage(f.a).garage),before);assert.equal(f.e.context.document.body.querySelectorAll('.garage-workshop-offer').length,3);
 f.choose('local-energy');f.e.setQuantity(2);assert.match(f.e.get('.garage-workshop-quote').textContent,/40 盒币.*2000 能量包/);f.e.button('购买').click();assert.match(f.e.get('.garage-workshop-confirm-copy').textContent,/合计 40 盒币/);assert.equal(f.e.get('.garage-workshop-quantity').disabled,true);assert.equal(f.writes().length,1);f.e.button('取消').click();assert.equal(f.e.get('.garage-workshop-confirmation'),null);assert.equal(f.writes().length,1);assert.equal(f.store.getProfile(f.a).coins,coins);
});

test('all three actual server offers buy quoted quantity with exact body/open receipt and update owned resources once',async t=>{
 const f=await fixture(t);await f.marketEntry();const before=f.store.getGarage(f.a).garage,coins=f.store.getProfile(f.a).coins;for(const [id,quantity]of [['local-wrench',3],['local-energy',2],['local-egg-crystal',1]]){const receipt=await f.buy(id,quantity);assert.equal(receipt.offerId,id);assert.equal(receipt.quantity,quantity);assert.equal(receipt.marketReceiptId,f.e.api.state.marketOpenReceiptId);}
 const final=f.store.getGarageWorkshop(f.a);assert.equal(final.garage.wrenches,before.wrenches+3);assert.equal(final.garage.energy,before.energy+2000);assert.equal(final.garage.eggCrystals,before.eggCrystals+1);assert.equal(final.profile.coins,coins-63);assert.equal(final.workshop.marketPurchases.length,3);assert.equal(f.writes().length,4);
 for(const row of f.writes().slice(1)){assert.deepEqual(Object.keys(row.options.body).sort(),['action','requestId','expectedVersion','offerId','quantity','marketReceiptId'].sort());assert.equal(row.options.adoptProfile,false);assert.equal(row.account,f.a);assert.ok(/^[A-Za-z0-9_-]{8,80}$/.test(row.options.body.requestId));}assert.match(f.e.get('.garage-workshop-purchase-completed').textContent,/20 盒币/);
});

test('invalid quantities and unaffordable quote cannot buy; quoted selection stays fixed behind the confirmation',async t=>{
 const f=await fixture(t);await f.marketEntry();for(const invalid of ['',0,101,-1,1.5,'1e2','NaN']){f.e.setQuantity(invalid);assert.equal(f.e.button('购买').disabled,true);f.e.button('购买').click();assert.equal(f.e.get('.garage-workshop-confirmation'),null);}assert.equal(f.writes().length,1);
 f.e.setQuantity(2);f.e.button('购买').click();const confirmation=f.e.get('.garage-workshop-confirm-copy').textContent;const input=f.e.get('.garage-workshop-quantity');f.e.setQuantity(100);assert.equal(input.disabled,true);assert.equal(f.e.get('.garage-workshop-confirm-copy').textContent,confirmation);assert.ok(f.e.context.document.body.querySelectorAll('.garage-workshop-offer').every(node=>node.disabled));f.e.button('确认购买').click();await settle();assert.equal(f.store.getGarageWorkshop(f.a).workshop.marketPurchases[0].quantity,2);
 f.store.bank(f.a,'deposit',f.store.getProfile(f.a).coins-50);f.e.adopt(f.store.getProfile(f.a));f.choose('local-energy');f.e.setQuantity(3);assert.match(f.e.get('.garage-workshop-quote').textContent,/60 盒币/);assert.equal(f.e.button('购买').disabled,true);assert.equal(f.writes().length,2);
});

test('duplicate/detached purchase and research controls cannot submit additional mutations',async t=>{
 const f=await fixture(t);await f.marketEntry();f.e.setQuantity(2);f.e.button('购买').click();const confirm=f.e.button('确认购买');f.hold('POST');confirm.click();confirm.click();const post=f.calls.at(-1);assert.equal(f.writes().length,2);f.hold('');await post.deliver();confirm.click();assert.equal(f.writes().length,2);assert.equal(f.store.getGarageWorkshop(f.a).workshop.marketPurchases.length,1);
 f.e.api.close();await f.researchEntry();f.hold('POST');const start=f.e.button('开始研发');start.click();start.click();const job=f.calls.at(-1);assert.equal(f.writes().length,3);f.hold('');await job.deliver();start.click();assert.equal(f.writes().length,3);assert.ok(f.store.getGarageWorkshop(f.a).workshop.activeResearch);
});

test('close and same-owner reopen discard old GET/committed POST without old wallet adoption or automatic window return',async t=>{
 const f=await fixture(t);await f.marketEntry();f.choose('local-energy');f.e.setQuantity(1);f.e.button('购买').click();f.hold('POST');const coins=f.e.profile.coins,confirm=f.e.button('确认购买');confirm.click();const post=f.calls.at(-1);assert.equal(post.result.profile.coins,coins-20);f.e.api.close();f.hold('');await post.deliver();assert.equal(f.e.api.visible,false);assert.equal(f.e.profile.coins,coins);confirm.click();assert.equal(f.writes().length,2);
 f.hold('GET');const old=f.e.api.openResearch();await settle();const read=f.calls.at(-1);f.e.api.close();f.hold('');await f.e.api.openResearch();const accepted=f.e.api.state.version;await read.deliver();await old;assert.equal(f.e.api.mode,'research');assert.equal(f.e.api.state.version,accepted);assert.equal(f.e.profile.coins,coins-20);
});

test('owner/account/server/scene changes reject old authenticated responses and foreign garage controls',async t=>{
 const f=await fixture(t);await f.researchEntry();f.hold('POST');f.e.button('开始研发').click();const post=f.calls.at(-1);f.e.setOwner(f.b);assert.equal(f.e.api.visible,false);f.e.adopt(f.store.getProfile(f.b));f.hold('');await post.deliver();assert.equal(f.e.profile.account,f.b);assert.equal(f.e.api.visible,false);assert.equal(f.e.api.state,null);assert.equal(f.e.get('#garageWorkshopLayer'),null);
 f.e.setOwner(f.a);f.e.adopt(f.store.getProfile(f.a));f.e.garage.open();await settle();f.e.setOwner(f.b);f.e.garage.open();await settle();assert.equal(f.e.button('车库市场').disabled,true);assert.equal(await f.e.api.openResearch(),false);assert.equal(await f.e.api.openMarket(),false);f.e.garage.openCarDetails(f.opponent);assert.equal(f.e.get('.garage-car-detail-research').disabled,true);
 f.e.setOwner(f.a);await f.e.api.openResearch();f.e.adopt({...f.e.profile,revision:f.e.profile.revision+1,server:2});assert.equal(f.e.api.visible,false);f.e.scene('home');assert.equal(f.e.api.visible,false);assert.equal(f.e.get('#garageWorkshopLayer'),null);
});

test('scene return, pagehide and Escape clean timers and old buttons with no implicit research cancellation or finish',async t=>{
 const f=await fixture(t),job=await f.start(),finish=f.e.button('收取赛车'),before=f.writes().length;f.e.scene('home');f.e.scene('garage');assert.equal(f.e.api.visible,false);assert.equal([...f.e.intervals.values()].filter(row=>row.delay===200).length,0);finish.click();assert.equal(f.writes().length,before);await f.e.api.openResearch();assert.equal(f.e.api.state.activeResearch.jobId,job.jobId);const layer=f.e.get('#garageWorkshopLayer');layer.onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});assert.equal(f.e.api.visible,false);await f.e.api.openResearch();f.e.dispatch('pagehide');assert.equal(f.e.api.visible,false);assert.equal(f.e.intervals.size,0);assert.equal(f.e.timeouts.size,0);assert.equal(f.writes().length,before);assert.equal(f.store.getGarageWorkshop(f.a).workshop.activeResearch.jobId,job.jobId);
});

test('stale versions refresh without silently buying again or starting a second research',async t=>{
 const f=await fixture(t);await f.marketEntry();f.e.setQuantity(2);f.e.button('购买').click();const opened=f.e.api.state;f.store.garageWorkshopAction(f.a,{action:'openMarket',requestId:'other-market-open-123',expectedVersion:opened.version});f.e.button('确认购买').click();await settle();assert.match(f.e.get('.garage-workshop-status').textContent,/核对后重新操作/);assert.equal(f.store.getGarageWorkshop(f.a).workshop.marketPurchases.length,0);assert.equal(f.writes().length,2);assert.equal(f.e.api.state.version,opened.version+1);assert.equal(f.e.get('.garage-workshop-confirmation'),null);
});

test('current training/solo disable research and an existing own-room PK is rejected by real server without cost',async t=>{
 const f=await fixture(t);const training=f.store.garageAction(f.a,{action:'train',instanceId:f.own,mode:'basic'}).training;await f.researchEntry();assert.equal(f.e.button('开始研发').disabled,true);assert.match(f.e.get('.garage-workshop-research-message').textContent,/训练或比赛/);f.advance(60000);f.store.garageAction(f.a,{action:'finishTraining',trainingId:training.trainingId});const solo=f.store.garageAction(f.a,{action:'startRace',instanceId:f.own,mode:'solo'}).race;await f.e.api.refresh();assert.equal(f.e.button('开始研发').disabled,true);f.store.garageAction(f.a,{action:'abandonRace',raceId:solo.raceId});f.store.garageAction(f.a,{action:'buySupply',kind:'wrenches',quantity:15});
 f.room(f.b,f.a);f.store.garagePkAction(f.b,{action:'invite',garageOwner:f.a,ownCarInstanceId:f.opponent,opponentCarInstanceId:f.own,requestId:'workshop-pk-invite-123',expectedVersion:f.store.getGaragePk(f.b).garagePk.version});await f.e.api.refresh();const resources=copy(f.store.getGarage(f.a).garage);f.e.button('开始研发').click();await settle();assert.match(f.e.get('.garage-workshop-status').textContent,/赛车PK/);assert.deepEqual(copy(f.store.getGarage(f.a).garage),resources);assert.equal(f.store.getGarageWorkshop(f.a).workshop.activeResearch,null);
});

test('research resource shortage and unclaimed empty garage render actionable state, while market remains available',async t=>{
 const f=await fixture(t,{starter:false});await f.e.api.openResearch();assert.equal(f.e.button('开始研发').disabled,true);assert.match(f.e.get('.garage-workshop-research-message').textContent,/先领取/);await f.e.api.openMarket();assert.equal(f.e.context.document.body.querySelectorAll('.garage-workshop-offer').length,3);assert.equal(f.store.getGarage(f.a).garage.cars.length,0);assert.equal(f.writes().filter(row=>row.options.body.action==='startResearch').length,0);
});

test('network and malformed records cannot adopt data, wallet or fabricated cars; safe text never creates HTML markup',async t=>{
 const f=await fixture(t);f.reject();await f.e.api.openResearch();assert.match(f.e.get('.garage-workshop-status').textContent,/连接失败/);assert.equal(f.e.api.state,null);f.e.button('重新读取').click();await settle();assert.ok(f.e.api.state);const accepted=copy(f.e.api.state),coins=f.e.profile.coins;
 for(const corrupt of [value=>({...value,workshop:{...value.workshop,account:f.b}}),value=>({...value,workshop:{...value.workshop,version:-1}}),value=>({...value,garage:{...value.garage,owner:{account:f.b}}}),value=>({...value,catalog:{...value.catalog,recipes:[...value.catalog.recipes,{id:'original-fake-58'}]}})]){f.transform(corrupt);await f.e.api.refresh();assert.deepEqual(copy(f.e.api.state),accepted);assert.equal(f.e.profile.coins,coins);assert.match(f.e.get('.garage-workshop-status').textContent,/资料无效/);}f.transform(value=>({...value,catalog:{...value.catalog,recipes:[{...value.catalog.recipes[0],output:{...value.catalog.recipes[0].output,name:'<img src=x onerror=bad()>'}}]}}));await f.e.api.refresh();assert.match(f.e.get('.garage-workshop-research-description').textContent,/<img src=x/);assert.equal(f.e.context.document.body.querySelectorAll('img').filter(el=>el.src==='x').length,0);
});

test('lower workshop version, older server time and profile revisions cannot regress accepted resources or wallets',async t=>{
 const f=await fixture(t);await f.marketEntry();await f.buy('local-wrench',2);const accepted=copy(f.e.api.state),coins=f.e.profile.coins;f.transform(value=>({...value,workshop:{...value.workshop,version:0},profile:{...value.profile,coins:1}}));await f.e.api.refresh();assert.deepEqual(copy(f.e.api.state),accepted);assert.equal(f.e.profile.coins,coins);f.transform(value=>({...value,serverTime:value.serverTime-1000,profile:{...value.profile,coins:2}}));await f.e.api.refresh();assert.equal(f.e.profile.coins,coins);f.e.adopt({...f.e.profile,revision:f.e.profile.revision+100,coins:9876});await f.e.api.refresh();assert.equal(f.e.profile.coins,9876);assert.deepEqual(copy(f.e.api.state),accepted);
});

test('client installation preserves source-led shells and existing modules, with no finish/task shortcut or original template fabrication',()=>{
 const source=fs.readFileSync(path.join(__dirname,'../public/legacy/local-garage-workshop.js'),'utf8'),css=fs.readFileSync(path.join(__dirname,'../public/legacy/local-garage-workshop.css'),'utf8'),html=fs.readFileSync(path.join(__dirname,'../public/legacy/game.html'),'utf8'),bootstrap=fs.readFileSync(path.join(__dirname,'../public/legacy/local-bootstrap.js'),'utf8');
 assert.match(css,/car-browser\/cars-shell-v1\.png/);assert.match(css,/car-browser\/detail-shell-v1\.png/);assert.match(css,/#garageWorkshopLayer\{[^}]*z-index:770/);assert.match(html,/id="garageWorkshopStylesAnchor"/);
 const loader=fs.readFileSync(path.join(__dirname,'../public/legacy/local-scene-loading.js'),'utf8');
 assert.match(loader,/rooms:\['garage'\],id:'garageWorkshop'[^}]*'local-garage-workshop\.css[?']/);
 assert.match(html,/id="garageActivitiesAnchor"/);assert.doesNotMatch(html,/src="local-garage-(growth|workshop|pk)\.js/);
 assert.match(loader,/loadActivity\('local-garage-workshop\.js/);
 assert.match(bootstrap,/firstVisit\(\['garage'\],'BoxGarageWorkshop'\)/);assert.doesNotMatch(source,/innerHTML|specialAction|carMake_1|app_carMarket_|originalTemplateId\s*:/);assert.match(source,/adoptProfile:false/);assert.match(loader,/loadActivity\('local-garage-pk\.js/);
});

test('market purchase keeps the live lot current; equipment tab quotes and spends only on explicit confirmation',async t=>{
 const f=await fixture(t);await f.marketEntry();const before=f.e.garage.state;
 await f.buy('local-energy',1);
 assert.equal(f.e.garage.state.energy,before.energy+1000);
 assert.equal(f.e.garage.state.wrenches,before.wrenches);
 const paid=f.store.getProfile(f.a).coins;
 f.e.button('设备').click();await settle();
 assert.equal(f.e.api.visible,false);assert.equal(f.e.garage.mode,'equipment');
 assert.equal(f.e.button('解锁普通轮胎').disabled,true);assert.equal(f.store.getProfile(f.a).coins,paid);
 assert.equal(f.e.garage.state.energy,before.energy+1000);assert.equal(f.e.garage.state.tire,null);
});

test('车库五处旧设备 · 机械臂打开真实研发窗口，需另点开始研发才会扣材料',async t=>{
 const f=await fixture(t),{e}=f;
 e.garage.open();await settle();const point=e.get('.garage-growth-native-repair-arm');
 assert.equal(point.disabled,false);point.click();await settle();
 assert.equal(e.api.visible,true);assert.equal(e.garage.visible,false);
 assert.match(e.get('.garage-workshop-cost').textContent,/30 扳手 \/ 500 能量/);
 assert.equal(f.writes().length,0);
});

async function showcase(t){
 const f=await fixture(t);
 const {randomUUID}=require('node:crypto'),scope={account:f.a,scene:'garage',server:1};
 let busy=false,wallet=f.store.exchangeBoxCrystals(f.a,{requestId:randomUUID(),quantity:1,coinsPerCrystal:1000}).boxCrystals;
 f.e.context.BoxCrystals={
  uuid:randomUUID,capture:()=>scope,
  get state(){return {canTrade:!busy,scope,boxCrystals:busy?null:wallet};},
  reserveOperation(){if(busy)return null;busy=true;return ()=>{busy=false;};},
  accept(value){wallet=value.boxCrystals;}
 };
 await f.marketEntry();f.e.button('小车').click();
 return f;
}

test('车车商城查看和取消不购买，确认时锁定盒晶，连点不重复扣款，重新开窗保留购买状态',async t=>{
 const f=await showcase(t),e=f.e,w=e.context.BoxCrystals;
 const cards=e.context.document.body.querySelectorAll('.garage-workshop-offer');
 for(const label of ['冰淇淋车','苹果车'])assert.ok(cards.some(c=>c.getAttribute('aria-label')===label));
 e.button('购买车饰').click();assert.match(e.get('.garage-workshop-confirm-copy').textContent,/余额 1 → 0/);
 assert.equal(e.button('道具').disabled,true);e.button('取消').click();
 assert.equal(f.writes().length,1);assert.equal(w.state.boxCrystals.balance,1);
 e.button('购买车饰').click();f.hold('POST');
 const pay=e.button('确认购买');pay.click();pay.click();
 assert.equal(w.state.canTrade,false);assert.equal(f.writes().length,2);
 f.hold('');await f.writes()[1].deliver();
 assert.equal(w.state.canTrade,true);assert.equal(w.state.boxCrystals.balance,0);
 assert.ok(e.button('去装饰'));assert.ok(!e.button('购买车饰'));
 e.button('道具').click();assert.equal(e.get('.garage-workshop-purchase-completed'),null);
 e.api.close();await f.marketEntry();e.button('小车').click();
 assert.match(e.get('.garage-workshop-purchase-completed').textContent,/梦想翅膀.*1 盒晶/);
 assert.equal(f.store.getGarageWorkshop(f.a).workshop.marketPurchases.length,1);
});

test('车饰回执错位后重新只读核对收藏，未把错误回执当成功，也不重复付款',async t=>{
 const f=await showcase(t),e=f.e;
 e.button('购买车饰').click();
 f.transform(result=>({...result,purchase:{...result.purchase,requestId:'wrong'}}));
 e.button('确认购买').click();await settle();await settle();
 assert.match(e.errors.at(-1).message,/未能核对/);
 assert.equal(f.writes().filter(call=>call.options.body.action==='buyShowcase').length,1);
 assert.equal(e.context.BoxCrystals.state.canTrade,true);
 assert.equal(f.store.getBoxCrystals(f.a).boxCrystals.balance,0);
 assert.ok(e.button('去装饰'));assert.match(e.get('.garage-workshop-status').textContent,/已查到/);
});

test('付款后关窗，迟到回执不打开旧页面，下一次读取取回订单并释放钱包',async t=>{
 const f=await showcase(t),e=f.e;
 e.button('购买车饰').click();f.hold('POST');
 e.button('确认购买').click();const req=f.writes().at(-1);e.api.close();
 f.hold('');await req.deliver();await settle();
 assert.equal(e.api.visible,false);assert.equal(e.context.BoxCrystals.state.canTrade,true);
 await f.marketEntry();e.button('小车').click();assert.ok(e.button('去装饰'));
 assert.equal(e.context.BoxCrystals.state.boxCrystals.balance,0);
});

test('车库设备面板 · 十类可预览，取消不扣，确认防连点，收取后重开保留余额',async t=>{
 const f=await fixture(t),{e}=f;
 await f.marketEntry();e.button('设备').click();await settle();
 e.button('十类设备').click();await settle();
 const cards=()=>[...e.get('.garage-device-grid').querySelectorAll('.garage-device-card')];
 assert.equal(cards().length,10);
 cards()[9].click();assert.ok(e.button('购买设备').disabled);
 cards()[0].click();e.button('购买设备').click();e.button('取消').click();
 assert.equal(e.api.garage.energy,5000);assert.equal(e.api.state.marketPurchases.length,0);
 e.button('购买设备').click();
 const ok=e.button('确认安装');ok.click();ok.click();await settle();
 assert.equal(e.api.garage.energy,4700);assert.equal(e.api.state.marketPurchases.length,1);
 assert.match(e.get('.garage-device-hint').textContent,/已安装/);assert.ok(e.button('收取产出').disabled);
 e.advance(60000);assert.equal(e.button('收取产出').disabled,false);
 const collect=e.button('收取产出');collect.click();collect.click();await settle();
 assert.equal(e.api.garage.energy,4706);assert.equal(e.api.garage.xp,1);
 e.button('返回设备').click();await settle();
 assert.equal(e.garage.state.energy,4706);e.button('十类设备').click();await settle();
 assert.equal(e.api.garage.machines.fire.id,'garage-fire-1');assert.equal(e.api.state.marketPurchases.length,1);
 assert.equal(f.writes().filter(row=>row.options.body.action==='collectMachine').length,1);
});

test('升级前余额变化重新报价，错误订单仅复读一次，确认后关窗不再接纳过时界面',async t=>{
 const f=await fixture(t),e=f.e;
 await e.api.openMachines();await settle();e.button('购买设备').click();
 f.store.garageAction(f.a,{action:'buySupply',kind:'energy',quantity:1});
 e.button('确认安装').click();await settle();await settle();
 assert.equal(e.api.garage.energy,6000);assert.equal(e.api.state.marketPurchases.length,0);
 assert.match(e.get('.garage-workshop-status').textContent,/能量已变化/);
 e.button('购买设备').click();
 f.transform(result=>({...result,purchase:{...result.purchase,energyAfter:99}}));
 e.button('确认安装').click();await settle();await settle();
 assert.match(e.errors.at(-1).message,/设备回执/);
 assert.equal(e.api.garage.energy,5700);assert.equal(e.api.state.marketPurchases.length,1);
 assert.equal(f.writes().filter(row=>row.options.body.action==='buyMachine').length,2);
 e.advance(60000);f.hold('POST');e.button('收取产出').click();
 const pending=f.writes().at(-1);e.api.close();f.hold('');await pending.deliver();await settle();
 assert.equal(e.api.visible,false);await e.api.openMachines();await settle();
 assert.equal(e.api.garage.energy,5706);assert.equal(e.api.garage.xp,1);
 assert.ok(e.button('收取产出').disabled);
});

test('飞天小猪车 · 低等级可预览，二级后可买，取消和重复操作不再扣费，正确应用车饰与赛车两类独立订单',async t=>{
 const f=await showcase(t),e=f.e;
 const pig=()=>e.context.document.body.querySelectorAll('.garage-workshop-offer').find(c=>c.getAttribute('aria-label')==='飞天小猪车');
 pig().click();assert.ok(e.button('购买赛车').disabled);assert.match(e.get('.garage-market-copy').textContent,/需要车库 LV2/);
 e.api.close();
 const act=(action,body={})=>f.store.garageAction(f.a,{action,...body});
 act('installToolbox');f.advance(60000);act('collectEnergy');act('claimTask',{taskId:'garage-first-output'});
 await f.marketEntry();e.button('小车').click();pig().click();
 e.button('购买赛车').click();assert.ok(pig().disabled);
 e.button('取消').click();assert.equal(f.store.getBoxCrystals(f.a).boxCrystals.balance,1);
 e.button('购买赛车').click();
 const pay=e.button('确认购买');pay.click();pay.click();await settle();
 assert.equal(e.api.garage.cars.length,2);assert.equal(e.api.garage.selectedCarId,f.own);
 assert.equal(e.context.BoxCrystals.state.boxCrystals.balance,0);
 assert.equal(f.writes().filter(row=>row.options.body.action==='buyShowcase').length,1);
 assert.match(e.get('.garage-workshop-purchase-completed').textContent,/飞天小猪车/);
 e.button('查看小猪车').click();await settle();
 assert.equal(e.garage.mode,'carDetails');assert.match(e.get('.garage-car-detail-image').src,/41000005/);
 assert.equal(e.button('装饰').disabled,false);
 e.button('换成这辆').click();await settle();assert.match(e.get('.garage-floor-car').src,/41000005/);
 await f.marketEntry();e.button('小车').click();assert.ok(!e.get('.garage-workshop-purchase-completed'));
 pig().click();assert.ok(e.button('查看小猪车'));
});

test('双车 · 好友选车回库等待，完成时明确本次成本，继续研发恢复苹果配方',async t=>{
 const f=await fixture(t),{a,b,own,opponent,e,store,room}=f;
 room(a,b);
 const order=store.garageWorkshopAction(a,{action:'startPair',owner:b,server:1,recipeId:'garage-pair-v1',
  requestId:'pair-client-start',expectedVersion:0,instanceId:own,hostCarId:opponent},{sessionId:'client'});
 assert.equal(order.pairResearch.energy,4500);room(a);
 e.adopt(store.getProfile(a));await f.researchEntry();
 assert.ok(e.get('.garage-workshop-pair'));
 assert.match(e.get('.garage-workshop-countdown').textContent,/20 分 00 秒/);
 assert.equal(e.button('收取赛车').disabled,true);e.advance(1200000);
 assert.equal(e.button('收取赛车').disabled,false);e.button('收取赛车').click();await settle();
 assert.ok(e.get('.garage-workshop-pair-prize'));
 assert.equal(e.get('.garage-workshop-research-car'),null);
 assert.equal(e.get('.garage-workshop-cost').textContent,'已用 500 点能量');
 assert.equal(e.button('开始研发'),undefined);
 e.button('继续研发').click();await settle();
 assert.ok(e.get('.garage-workshop-research-car'));assert.ok(e.button('开始研发'));
 assert.equal(f.writes().length,1);assert.equal(store.getGarage(a).garage.cars.length,2);
});

test('双车 · 伪造倒计时不能替换服务器进度',async t=>{
 const f=await fixture(t),{a,b,own,opponent,e,store,room}=f;room(a,b);
 store.garageWorkshopAction(a,{action:'startPair',owner:b,server:1,recipeId:'garage-pair-v1',
  requestId:'invalid-client',expectedVersion:0,instanceId:own,hostCarId:opponent},{sessionId:'client'});
 room(a);e.adopt(store.getProfile(a));
 f.transform(result=>{result.workshop.activeResearch.readyAt-=1000000;return result;});
 await e.api.openResearch();await settle();
 assert.equal(e.button('收取赛车'),undefined);assert.equal(f.writes().length,0);
 assert.match(e.get('.garage-workshop-status').textContent,/记录无效/);
});

async function quickClient(t,left=51000){
 const f=await showcase(t),{a,b,own,opponent,e,store,room}=f;e.api.close();
 room(a,b);
 store.garageWorkshopAction(a,{action:'startPair',owner:b,server:1,recipeId:'garage-pair-v1',
  requestId:'pair-client-start',expectedVersion:f.writes()[0].result.workshop.version,instanceId:own,hostCarId:opponent},{sessionId:'client'});
 room(a);e.adopt(store.getProfile(a));f.advance(1200000-left);await e.api.openResearch();
 e.get('.garage-pair-rush').click();return f;
}

test('快速完成双车 · 分钟变化自动收起旧报价，免费等待到时不给钱包发请求',async t=>{
 const f=await quickClient(t,60500),{e}=f;
 assert.match(e.get('.garage-pair-amount').textContent,/需 2 盒晶/);
 assert.ok(e.button('兑换盒晶'));
 e.advance(500);assert.equal(e.get('.garage-pair-quote'),null);
 assert.match(e.get('.garage-workshop-status').textContent,/已按剩余时间/);
 e.get('.garage-pair-rush').click();assert.ok(e.button('确认扣款并收车'));
 e.button('免费等待').click();
 e.get('.garage-pair-rush').click();e.advance(60000);
 assert.equal(e.get('.garage-pair-quote'),null);assert.ok(e.get('.garage-pair-rush').hidden);
 assert.equal(e.button('收取赛车').disabled,false);e.button('收取赛车').click();await settle();
 assert.ok(e.get('.garage-workshop-pair-prize'));
 assert.equal(e.context.BoxCrystals.state.boxCrystals.balance,1);
 assert.deepEqual(f.writes().map(c=>c.options.body.action),['openMarket','finishResearch']);
});

test('快速完成双车 · 仅确认后付款、连点不重复扣、核对回执后展示新车与剩余盒晶',async t=>{
 const f=await quickClient(t),{e}=f;
 e.button('免费等待').click();
 assert.equal(f.writes().length,1);e.get('.garage-pair-rush').click();f.hold('POST');
 const confirm=e.button('确认扣款并收车');confirm.click();confirm.click();
 assert.equal(e.context.BoxCrystals.state.canTrade,false);assert.equal(f.writes().length,2);
 f.hold('');await f.writes().at(-1).deliver();
 assert.equal(e.context.BoxCrystals.state.canTrade,true);
 assert.equal(e.context.BoxCrystals.state.boxCrystals.balance,0);
 assert.match(e.get('.garage-workshop-duration').textContent,/快速完成 · 1 盒晶/);
 assert.match(e.get('.garage-workshop-research-description').textContent,/剩余 0 盒晶/);
 assert.ok(e.button('查看新车'));
 e.api.close();await e.api.openResearch();assert.ok(e.button('查看新车'));
});

test('快速完成双车 · 收据错位只读复核，迟到的回执不打开旧窗口',async t=>{
 for(const late of [false,true]){
  const f=await quickClient(t),{e}=f;
  if(late)f.hold('POST');else f.transform(value=>{value.researchCompletion.rush.requestId='bad';return value;});
  e.button('确认扣款并收车').click();await settle();
  if(late){
   e.api.close();f.hold('');await f.writes().at(-1).deliver();
   assert.equal(e.api.visible,false);await e.api.openResearch();
  }else{
   await settle();assert.match(e.errors.at(-1).message,/未能核对/);
   assert.match(e.get('.garage-workshop-status').textContent,/未再次扣款/);
  }
  assert.ok(e.button('查看新车'));assert.equal(f.writes().length,2);
  assert.equal(e.context.BoxCrystals.state.boxCrystals.balance,0);assert.equal(e.context.BoxCrystals.state.canTrade,true);
 }
});

async function lessonClient(t){
 const f=await fixture(t),{e}=f;let visits=0;
 e.context.BoxSocial.open=()=>{visits++;};
 const show=async label=>{e.garage.openGuide();await settle();e.button(label).click();await settle();};
 return {...f,show,visits:()=>visits};
}

test('跑跑攻略 · 保留录像两张奖励卡，翻页不提交，唛唛只在明确操作后打开',async t=>{
 const f=await lessonClient(t),{e,store,a}=f;
 const state=store.getGarage(a).garage;
 await f.show('小车研发');
 const tabs=()=>e.context.document.body.querySelectorAll('.garage-coach-tab');
 assert.equal(tabs().length,3);assert.match(e.get('.garage-coach-body').textContent,/唛唛/);
 e.button('下一步').click();assert.match(e.get('.garage-coach-body').textContent,/双车研发/);
 e.button('上一步').click();tabs()[2].click();assert.match(e.get('.garage-coach-progress').textContent,/500 能量/);
 assert.equal(f.visits(),0);e.button('返回攻略').click();await settle();
 assert.equal(e.context.document.body.querySelectorAll('.garage-lesson-tooltip').length,2);
 assert.equal(e.context.document.body.querySelectorAll('.garage-growth-guide-empty').length,6);
 e.button('小车研发').click();await settle();tabs()[2].click();e.button('打开唛唛').click();
 assert.equal(f.visits(),1);assert.equal(e.garage.visible,false);assert.equal(f.writes().length,0);
 assert.deepEqual(store.getGarage(a).garage,state);
});

test('跑跑攻略 · 真实研发开工、到期和收取后重读，能回到进度和对应的实车',async t=>{
 const f=await lessonClient(t),{e,a,b,own,opponent,store,room}=f;room(a,b);
 const job=store.garageWorkshopAction(a,{action:'startPair',owner:b,server:1,recipeId:'garage-pair-v1',
  requestId:'coach-client-pair',expectedVersion:0,instanceId:own,hostCarId:opponent},{sessionId:'client'}).pairResearch.activeResearch;
 room(a);e.adopt(store.getProfile(a));
 await f.show('小车研发');assert.match(e.get('.garage-coach-progress').textContent,/双车研发 · 还需 20 分/);
 e.advance(1200000);assert.match(e.get('.garage-coach-progress').textContent,/可以收车/);
 assert.equal(f.writes().length,0);assert.equal(store.getGarage(a).garage.cars.length,1);
 e.button('去看研发').click();await settle();e.button('收取赛车').click();await settle();
 const done=e.api.state.researchHistory[0].researchCompletion;
 assert.equal(done.jobId,job.jobId);e.api.close();await f.show('小车研发');
 assert.match(e.get('.garage-coach-progress').textContent,/已完成双车研发/);
 e.button('查看新车').click();assert.equal(e.garage.mode,'carDetails');
 assert.equal(e.get('.garage-car-detail-image').src,done.output.image);
 assert.equal(f.writes().length,1);assert.equal(f.visits(),0);
});

test('跑跑攻略 · 设备页自动定位已有购买，浏览不扣能量，到时只提示未代领',async t=>{
 const f=await lessonClient(t),{e,a,store}=f;
 await f.show('设备购买');assert.match(e.get('.garage-coach-progress').textContent,/简易灭火器.*300/);
 e.button('下一步').click();e.button('下一步').click();
 assert.equal(f.writes().length,0);e.button('去选设备').click();await settle();
 assert.equal(e.api.mode,'machines');assert.equal(store.getGarage(a).garage.energy,5000);
 e.button('购买设备').click();e.button('确认安装').click();await settle();e.api.close();
 await f.show('设备购买');assert.match(e.get('.garage-coach-progress').textContent,/已购买 简易灭火器/);
 e.advance(60000);assert.match(e.get('.garage-coach-progress').textContent,/可以收取/);
 assert.equal(store.getGarage(a).garage.energy,4700);assert.equal(f.writes().length,2);
 e.button('去看设备').click();await settle();e.button('收取产出').click();await settle();
 assert.equal(store.getGarage(a).garage.energy,4706);
 assert.deepEqual(f.writes().map(r=>r.options.body.action),['openMarket','buyMachine','openMarket','collectMachine']);
});

test('跑跑攻略 · 错账号或旧回包不进入当前教程，切到好友后清空计时',async t=>{
 const f=await lessonClient(t),{a,b,e}=f;
 f.transform(v=>({...v,workshop:{...v.workshop,account:b}}));
 await f.show('小车研发');assert.ok(e.button('重新读取'));assert.equal(e.get('.garage-coach-progress'),null);
 f.hold('GET');e.button('重新读取').click();await settle();
 const late=f.calls.at(-1);e.setOwner(b);await late.deliver();
 assert.equal(e.garage.visible,false);assert.equal(e.get('.garage-coach-progress'),null);
 assert.equal(f.writes().length,0);
 f.hold('');e.setOwner(a);await f.show('设备购买');assert.ok(e.get('.garage-coach-progress'));
 e.setOwner(b);assert.equal(e.garage.visible,false);assert.equal(f.visits(),0);
});

test('车位卡 · 未到等级可查看两种卡，再从道具返回原来的能量补给',async t=>{
 const f=await fixture(t);await f.marketEntry();
 f.e.button('车位卡').click();
 assert.equal(f.e.button('需要 20 级').disabled,true);
 assert.equal(f.e.button('需要 30 级').disabled,true);
 f.e.button('返回道具').click();
 f.choose('local-energy');f.e.setQuantity(2);
 assert.match(f.e.get('.garage-workshop-quote').textContent,/40 盒币.*2000 能量包/);
 assert.deepEqual(f.writes().map(r=>r.options.body.action),['openMarket']);
});

test('新车 · 收到的是同款的另一辆，点放入车位需再次确认，取消和重读不换当前赛车',async t=>{
 const f=await fixture(t),{e,a,own,store}=f;
 const job=await f.start();
 assert.equal(e.garage.state.newCar.readyAt,job.readyAt);
 e.api.close();
 assert.ok(e.get('.garage-floor-new'));
 e.get('.garage-floor-new').click();await settle();e.advance(60000);
 e.button('收取赛车').click();await settle();
 assert.equal(e.garage.state.newCar,undefined);
 e.button('放入车位').click();await settle();
 assert.match(e.get('.garage-bay-cars').textContent,/#02/);
 e.button('再想想').click();e.button('返回车库').click();
 assert.equal(store.getGarage(a).garage.parking.version,0);
 assert.equal(e.get('.garage-floor-new'),null);
 await f.researchEntry();e.button('放入车位').click();await settle();
 const ok=e.button('确认停放');ok.click();ok.click();await settle();
 const {garage:g,workshop:w}=store.getGarageWorkshop(a);
 assert.equal(g.selectedCarId,own);
 assert.equal(g.parking.spaces[1].instanceId,w.researchHistory[0].researchCompletion.outputInstanceId);
 assert.equal(g.parking.version,1);
 e.button('返回车库').click();await f.researchEntry();
 assert.equal(e.button('已停 2 号位').disabled,true);
 assert.equal(f.writes().length,2);
});
test('新车 · 不采纳错配的收车结果，读档恢复上次真实车型',async t=>{
 const f=await fixture(t),{e,a,store}=f;
 await f.start();e.advance(60000);
 f.transform(r=>{r.researchCompletion.outputInstanceId=f.own;return r;});
 e.button('收取赛车').click();await settle();
 assert.equal(e.get('.garage-new-parking'),null);
 assert.match(e.get('.garage-workshop-status').textContent,/收据/);
 await e.api.refresh();
 assert.equal(e.button('放入车位').disabled,false);
 assert.equal(store.getGarage(a).garage.cars.length,2);assert.equal(f.writes().length,2);
});
async function sixAtHome(t,count=6){
 const f=await fixture(t),{a,b,store,room,own,opponent,e}=f;
 room(a,b);
 const ids=[];
 for(let i=0;i<count;i++){
  const res=store.garageWorkshopAction(a,{action:'startPair',owner:b,server:1,recipeId:'garage-pair-v1',
   requestId:'six-client-'+i,expectedVersion:i,...(i&&{expectedActive:i}),instanceId:own,
   hostCarId:opponent},{sessionId:'client'});
  ids.push(res.pairResearch.activeResearch.jobId);f.advance(1000);
 }
 room(a);e.adopt(store.getProfile(a));
 const slots=()=>e.context.document.body.querySelectorAll('.garage-queue-job');
 return {...f,ids,slots};
}

test('六车面板 · 同时计时，选择第四辆，逐辆收取，旧按钮和图鉴不触发额外领取',async t=>{
 const f=await sixAtHome(t),{e,ids,slots}=f;
 await f.researchEntry();
 assert.equal(slots().length,6);assert.equal(slots()[0].getAttribute('aria-pressed'),'true');
 const detached=slots()[0];slots()[3].click();detached.click();
 assert.equal(slots()[3].getAttribute('aria-pressed'),'true');assert.equal(f.writes().length,0);
 e.advance(1200000-6000);
 assert.match(slots()[0].textContent,/可收/);assert.match(slots()[3].textContent,/0:03/);
 assert.equal(e.button('收取赛车').disabled,true);
 e.advance(3000);const collect=e.button('收取赛车');
 collect.click();collect.click();await settle();
 assert.equal(f.writes().length,1);assert.equal(f.writes()[0].options.body.jobId,ids[3]);
 assert.equal(slots().length,5);assert.ok(e.get('.garage-workshop-pair-prize'));
 assert.ok(e.button('查看新车'));assert.equal(e.button('开始研发'),undefined);
 e.button('下一辆').click();await settle();
 assert.equal(e.button('收取赛车').disabled,false);assert.equal(f.writes().length,1);
 e.button('收取赛车').click();await settle();
 assert.equal(f.writes()[1].options.body.jobId,ids[0]);
 assert.equal(slots().length,4);assert.equal(f.store.getGarage(f.a).garage.cars.length,3);
});

test('六车面板 · 重复单号和旧单矛盾须重读，错车回执不能换掉正在看的进度',async t=>{
 const f=await sixAtHome(t,2),{e,slots,ids}=f;
 f.transform(r=>{r.workshop.researchQueue[1].jobId=r.workshop.researchQueue[0].jobId;return r;});
 await e.api.openResearch();
 assert.equal(slots().length,0);assert.match(e.get('.garage-workshop-status').textContent,/重新读取/);
 f.transform(null);await e.api.refresh();assert.equal(slots().length,2);
 slots()[0].click();e.advance(1200000);
 f.transform(r=>{if(r.researchCompletion)r.researchCompletion.jobId=ids[1];return r;});
 e.button('收取赛车').click();await settle();
 assert.equal(slots().length,2);assert.equal(f.writes().length,1);
 assert.equal(e.get('.garage-workshop-pair-prize'),null);
 f.transform(null);await e.api.refresh();assert.equal(e.api.state.researchQueue.length,1);
 assert.ok(e.get('.garage-workshop-pair-prize'));assert.ok(e.button('下一辆'));
 assert.equal(f.store.getGarage(f.a).garage.cars.length,2);
 e.button('下一辆').click();await settle();
 assert.equal(slots().length,0);assert.equal(e.api.state.activeResearch.jobId,ids[1]);
});
