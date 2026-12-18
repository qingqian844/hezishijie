const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/garage-client-harness.cjs');
async function press(e,...keys){
 for(const key of keys){
  const item=key.startsWith('.')?e.get(key):e.button(key);
  assert.ok(item,'missing '+key+' on '+e.api.mode);assert.ok(!item.disabled,key+' disabled');item.click();await settle();
 }
}
async function enter(e){
 e.context.BoxScenes={current:'garage'};
 await e.events['box:scenechanged']({detail:{id:'garage'}});await settle();
}
const matching=(e,action)=>e.requests.filter(row=>row.options.body?.action===action);
async function goTrain(e){
 e.api.openGuide();await settle();await press(e,'.garage-growth-guide-card');
 if(e.button('下一步'))await press(e,'下一步');
 await press(e,'点击小车，开始训练','.garage-lesson-pick','训练');
}
async function race(e){
 e.api.openGuide();await settle();
 const cards=[...e.get('.garage-growth-guide-grid').querySelectorAll('button')];
 cards[1].click();await press(e,'开始教学','继续','.garage-demo-select-car','挑战赛');
 assert.equal(e.api.raceDemo.phase,'rivals');
 assert.equal(e.get('.garage-lesson-rivals').children.length,7);
 await press(e,'挑战烦不怕');e.advance(1800);e.advance(1800);
 await press(e,'.garage-demo-bubble');e.advance(2400);
 await press(e,'知道了');e.advance(650);await press(e,'继续');
}
test('first visit: four items, four slides, one real lap, two stamped rewards with 11:52 balances and silent replay',async()=>{
 const e=await setup();await enter(e);assert.equal(e.api.mode,'lesson');
 await press(e,'下一步');const gifts=e.get('.garage-lesson-items');
 assert.deepEqual(gifts.children.map(node=>node.textContent),['苹果车+1','简易工具箱+1','扳手+30','能量+5000']);
 await press(e,'领取装备','下一步');
 for(const name of ['训练','比赛','研发','设备']){
  assert.ok(e.get('.garage-lesson-topic').textContent.startsWith(name));await press(e,'下一步');
 }
 await press(e,'打开小车攻略');
 const tips=[...e.get('.garage-growth-guide-grid').querySelectorAll('.garage-lesson-tooltip')];
 assert.deepEqual(tips.map(x=>x.textContent),['奖励物品扳手：2能量：300','奖励物品扳手：3能量：150']);
 await goTrain(e);await press(e,'训练');assert.equal(e.api.state.wrenches,30);
 await press(e,'快速完成','取消');assert.equal(e.api.state.eggCrystals,0);assert.equal(e.saved.coins,3000);
 e.advance(59999);assert.ok(!e.button('训练完成'));e.advance(1);
 await press(e,'训练完成','返回车库','领取训练奖励');assert.equal(e.api.state.energy,5300);
 const win=e.get('.garage-lesson-win');assert.equal(win.textContent,'恭喜完成训练教程');
 e.advance(1800);e.api.onProfile({...e.profile,coins:3000});assert.equal(e.get('.garage-lesson-win'),win);
 e.advance(50);assert.equal(e.api.mode,'guide');assert.equal(e.get('.garage-lesson-gains').textContent,'+300+2');
 await race(e);await press(e,'返回攻略');assert.equal(e.get('.garage-lesson-win').textContent,'恭喜完成比赛教程');
 e.advance(1850);assert.equal(e.get('.garage-lesson-gains').textContent,'+150+3');
 const g=e.api.state;assert.equal(g.wrenches,35);assert.equal(g.energy,5450);
 assert.equal(g.cars[0].xp,20);assert.equal(g.tutorial.raced,false);assert.equal(g.race,null);
 assert.equal(e.saved.coins,3000);assert.equal(g.eggCrystals,0);
 e.api.close();await enter(e);assert.ok(!e.api.visible);
 await goTrain(e);await press(e,'完成回顾','返回攻略');assert.deepEqual(e.api.state,g);
 assert.equal(matching(e,'train').length,1);assert.equal(matching(e,'claimTrainingLesson').length,1);
 assert.equal(e.intervals.size,0);
});
test('confirmation, exact one-crystal deduction, canceled supply and reentry do not bypass settlement',async()=>{
 const e=await setup({claimed:true});await goTrain(e);await press(e,'训练','快速完成','20 盒币兑换 1 蛋晶','取消');
 assert.equal(e.saved.coins,2980);assert.equal(e.api.state.eggCrystals,1);
 e.api.close();e.api.openGuide();await settle();await press(e,'.garage-growth-guide-card','快速完成');
 e.defer(true);const confirm=e.button('确定');confirm.click();confirm.click();
 assert.equal(matching(e,'quickFinish').length,1);e.requests.at(-1).resolve();await settle();e.defer(false);
 assert.equal(e.api.state.eggCrystals,0);assert.equal(e.api.state.cars[0].xp,20);
 await press(e,'跳过','小车攻略','.garage-growth-guide-card','领取训练奖励');
 assert.equal(e.api.state.energy,5300);assert.equal(e.api.state.wrenches,32);
});
test('skip before claiming is durable; interruptions and guest arrivals never reopen the lesson or claim rewards',async()=>{
 const e=await setup();await enter(e);await press(e,'跳过');
 assert.equal(e.api.mode,'garage');assert.ok(e.api.state.canClaimStarter);
 await enter(e);assert.equal(e.api.visible,false);
 const f=await setup();f.defer('all');const late=enter(f);f.events['box:scenechange']();
 f.requests.at(-1).resolve();await late;assert.ok(!f.api.visible);
 f.context.BoxSocial={ownerForScene:()=> '2000002'};const count=f.requests.length;
 await enter(f);assert.equal(f.requests.length,count);assert.equal(f.api.visible,false);
});
test('a lost race response cannot indicate success, grant extra rewards or reopen after scene exit',async()=>{
 const e=await setup({claimed:true});await race(e);e.defer(true);
 e.button('返回攻略').click();const first=e.requests.at(-1);assert.equal(first.options.body.action,'claimRaceLesson');
 first.reject(Error('暂时未连上'));await settle();assert.match(e.get('.garage-growth-status').textContent,/暂时未连上/);
 assert.equal(e.api.state.energy,5000);assert.equal(e.api.raceDemo.phase,'ending');
 e.button('返回攻略').click();const retry=e.requests.at(-1);e.api.close();retry.resolve();await settle();
 assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);e.api.openGuide();await settle();
 assert.equal(e.api.state.energy,5150);assert.equal(e.api.state.lessons.racing,true);
});

test('floor, tasks, LV2 unlock and individual clocks use authoritative garage state from the recorded route',async()=>{
 const e=await setup({claimed:true});await enter(e);await goTrain(e);await press(e,'训练');
 e.advance(60000);await press(e,'训练完成','返回车库','领取训练奖励');e.advance(1850);
 await race(e);await press(e,'返回攻略');e.advance(1850);
 await press(e,'返回车库');assert.equal(e.api.state.equipment.ready,true);
 assert.ok(!e.get('.garage-tire-rack'));
 await press(e,'关闭');assert.ok(e.get('#garagePlayerLot'));
 const stale=e.get('.garage-floor-toolbox');await press(e,'.garage-floor-task');
 assert.equal(e.get('.garage-growth-task-progress').textContent,'0/1');assert.ok(e.button('完成任务').disabled);
 await press(e,'关闭');stale.click();await settle();assert.equal(matching(e,'collectEnergy').length,0);
 await press(e,'.garage-floor-toolbox');assert.equal(e.get('.garage-toolbox-gain').textContent,'+1+4');
 assert.equal(e.api.state.energy,5454);assert.equal(e.api.visible,false);
 assert.ok(e.get('.garage-floor-hud').textContent.includes('5454'));assert.ok(!e.get('.garage-floor-bubble'));
 await press(e,'.garage-floor-task','完成任务');
 assert.equal(e.api.state.level,2);assert.equal(e.api.state.energy,5654);
 await press(e,'.garage-unlocked-tire');assert.ok(e.get('.garage-tire-after').textContent.includes('5 分钟'));
 await press(e,'取消','设备');assert.equal(matching(e,'unlockTire').length,0);
 await press(e,'解锁普通轮胎');e.defer(true);
 const unlock=e.button('解锁');unlock.click();unlock.click();assert.equal(matching(e,'unlockTire').length,1);
 assert.equal(e.api.state.energy,5654);e.requests.at(-1).resolve();await settle();e.defer(false);
 assert.equal(e.api.state.energy,4854);assert.ok(!e.get('.garage-tire-bubble').disabled);
 await press(e,'.garage-tire-bubble');assert.equal(e.get('.garage-tire-gain').textContent,'+3+12');
 await press(e,'小车任务','完成任务');assert.equal(e.api.state.wrenches,41);assert.equal(e.api.state.energy,5076);
 await press(e,'前往设备');const clocks=()=>[...e.get('.garage-machine-list').querySelectorAll('.garage-machine-clock')].map(x=>x.textContent);
 assert.deepEqual(clocks(),['下一次 1:00','下一次 5:00']);e.advance(60000);
 assert.ok(e.button('收取轮胎产出').disabled);await press(e,'收取能量');
 assert.equal(e.api.state.tasks.active.progress,1);e.advance(240000);
 assert.deepEqual(clocks(),['产出已就绪','产出已就绪']);await press(e,'关闭');
 assert.equal(e.intervals.size,0);assert.equal(e.get('.garage-floor-tire').attributes['aria-label'],'收取普通轮胎产出');
 await press(e,'.garage-floor-tire');assert.equal(e.api.state.tasks.active.progress,2);
 assert.ok(!e.api.visible);e.events['box:scenechange']();
 assert.ok(!e.get('#garagePlayerLot'));assert.equal(e.saved.coins,3000);assert.deepEqual(e.errors,[]);
});
test('closing mid-unlock keeps the receipt, never reopens a panel and never grants output on a read',async()=>{
 const e=await setup({claimed:true});await enter(e);e.api.openEquipment();await settle();
 await press(e,'安装工具箱');e.advance(60000);await press(e,'收取能量','小车任务','完成任务','.garage-unlocked-tire');
 e.defer(true);e.button('解锁').click();const pending=e.requests.at(-1);
 e.api.close();pending.resolve();await settle();e.defer(false);
 assert.ok(!e.api.visible);assert.ok(e.get('.garage-floor-tire'));assert.equal(e.api.state.energy,4404);
 await enter(e);assert.equal(e.api.state.energy,4404);assert.equal(matching(e,'collectTire').length,0);
 const tire=e.get('.garage-floor-tire');e.context.BoxSocial={ownerForScene:()=> '2000002'};
 tire.click();await settle();assert.equal(matching(e,'collectTire').length,0);assert.equal(e.api.visible,false);
});

test('the portable car book waits for its own sheet, retries, cancels and never arrives under a stale owner',async t=>{
 const e=await setup({claimed:true});t.after(()=>e.db.close());
 e.context.BoxScenes={current:'1'};
 const pending=[];
 e.context.BoxSceneLoading={prepareStyles(id){
  assert.equal(id,'garageInventory');
  return new Promise((resolve,reject)=>pending.push({resolve,reject}));
 }};
 assert.equal(e.api.openCars(),true);assert.equal(e.api.mode,'pending');
 assert.equal(e.requests.length,0);assert.ok(!e.get('.garage-cars-grid'));
 pending[0].reject(Error('offline'));await settle();
 assert.equal(e.get('.garage-book-wait').children[0].getAttribute('role'),'alert');
 await press(e,'重试');pending[1].resolve();await settle();
 assert.equal(e.api.mode,'cars');assert.equal(e.requests.length,1);
 assert.equal(e.context.BoxScenes.current,'1');assert.ok(e.get('.garage-cars-owned'));
 e.api.close();e.api.openCars();await press(e,'取消');pending[2].resolve();await settle();
 assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);
 e.api.openCars();e.api.setOwner('2000002');pending[3].resolve();await settle();
 assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);
 e.api.setOwner();e.api.openCars();e.events['box:scenechange']();pending[4].reject(Error());await settle();
 assert.equal(e.api.visible,false);assert.equal(e.requests.length,1);
});
test('outside the garage research and paint go home, wait for authoritative presence and retain the chosen car without spending',async t=>{
 const e=await setup({claimed:true});t.after(()=>e.db.close());
 let trip,gate,research=0;
 const outside=()=>{e.context.BoxScenes={current:'1'};e.api.close();};
 outside();e.context.BoxSocial={goHome(options){trip=options;}};
 e.context.BoxOnline={ensureSceneProfile({isCurrent}){return new Promise(resolve=>gate={isCurrent,resolve});}};
 e.context.BoxGarageWorkshop={openResearch(){research++;}};
 function arrive(){
  assert.equal(trip.scene,'garage');e.context.BoxScenes.current='garage';
  e.events['box:scenechanged']({detail:{id:'garage'}});trip.onReady();
  assert.equal(e.api.mode,'pending');assert.equal(gate.isCurrent(),true);
 }
 e.api.openCars();await settle();await press(e,'研发');arrive();
 assert.equal(research,0);await press(e,'取消');assert.equal(gate.isCurrent(),false);
 gate.resolve();await settle();assert.equal(research,0);assert.equal(e.api.visible,false);
 outside();e.api.openCars();await settle();await press(e,'.garage-cars-owned','研发');arrive();
 gate.resolve();await settle();assert.equal(research,1);
 outside();e.api.openCars();await settle();await press(e,'.garage-cars-owned');
 const id=e.api.state.cars[0].instanceId;await press(e,'装饰');arrive();
 gate.resolve();await settle();
 assert.equal(e.api.mode,'paint');await press(e,'取消');assert.equal(e.api.mode,'carDetails');
 assert.equal(e.api.state.cars[0].instanceId,id);assert.ok(e.button('返回我的赛车'));
 assert.equal(e.requests.filter(x=>x.options.method).length,0);
});

test('车库五处旧设备 · 查看、试装、检查设备和进入赛道只导航，不自动花资源',async t=>{
 const e=await setup({claimed:true});t.after(()=>{e.api.close();e.db.close();});
 e.context.BoxScenes={current:'garage'};
 for(const [part,mode] of [['screen-workbench','tune'],['capsule-platform','paint'],['red-machine','equipment'],['steering-emblem','raceGuide']]){
  e.api.open();await settle();
  const point=e.get('.garage-growth-native-'+part);
  assert.equal(point.tagName,'button');assert.equal(point.disabled,false);
  assert.doesNotMatch(point.getAttribute('aria-label'),/资料暂缺/);
  point.click();await settle();assert.equal(e.api.mode,mode);
  point.click();await settle();assert.equal(e.api.mode,mode);
 }
 e.api.open();await settle();
 assert.equal(e.get('.garage-growth-native-repair-arm').disabled,true);
 assert.equal(e.requests.filter(r=>r.options.method==='POST').length,0);
});
test('车库五处旧设备 · 空车库和训练中的赛车不会被误改装、重开比赛',async t=>{
 const e=await setup();t.after(()=>{e.api.close();e.db.close();});
 e.api.open();await settle();
 const tools=['screen-workbench','capsule-platform','steering-emblem'];
 for(const name of tools)assert.equal(e.get('.garage-growth-native-'+name).disabled,true);
 await press(e,'领取赛车装备');
 for(const name of tools)assert.equal(e.get('.garage-growth-native-'+name).disabled,false);
 const car=e.api.state.cars[0];
 e.store.garageAction(e.profile.account,{action:'train',instanceId:car.instanceId,mode:e.store.garageCatalog().modes[0].id});
 e.api.open();await settle();
 for(const name of tools)assert.equal(e.get('.garage-growth-native-'+name).disabled,true);
 assert.equal(e.get('.garage-growth-native-red-machine').disabled,false);
 assert.equal(e.requests.filter(r=>r.options.method==='POST').length,1);
});
