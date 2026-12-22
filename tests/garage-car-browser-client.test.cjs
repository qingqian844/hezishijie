const test=require('node:test'),assert=require('node:assert/strict');
const {setup,settle}=require('./helpers/garage-client-harness.cjs');
const all=(e,selector)=>[...e.context.document.body.querySelectorAll(selector)];
const writes=e=>e.requests.filter(row=>row.options.method==='POST');
const savedGarage=e=>e.db.prepare('SELECT data FROM garage_state WHERE account=?').get('1000001')?.data??null;
function replaceCars(e,count){
 const before=JSON.parse(savedGarage(e));
 before.cars=Array.from({length:count},(_,index)=>({...before.cars[0],instanceId:'owned-'+index,name:'真实赛车 '+(index+1),xp:index*100}));
 before.selectedCarId=before.cars[0]?.instanceId??null;
 e.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(before),'1000001');
 return before;
}

test('unclaimed garage list keeps six empty slots, cannot copy the recorded three cars or spend/grant assets',async()=>{
 const e=await setup(),profile=JSON.stringify(e.saved),garage=savedGarage(e);
 assert.equal(e.api.openCars(),true);assert.equal(e.api.mode,'cars');await settle();
 assert.equal(all(e,'.garage-cars-owned').length,0);assert.equal(all(e,'.garage-cars-empty').length,6);
 assert.equal(e.get('.garage-cars-page').textContent,'1/1');assert.equal(e.button('上一页').disabled,true);assert.equal(e.button('下一页').disabled,true);
 assert.equal(e.api.openCarDetails('another-player-car'),false);assert.equal(e.api.openCarDetails(),false);
 assert.equal(e.api.state.cars.length,0);assert.equal(writes(e).length,0);assert.equal(JSON.stringify(e.saved),profile);assert.equal(savedGarage(e),garage);
 assert.equal(e.profile.inventory.transports.length,1);assert.equal(e.get('.garage-cars-message').textContent,'你的车库还没有赛车');
});

test('real owned car opens recorded field hierarchy with five appearance previews and explicit unknown rules, entirely read-only',async()=>{
 const e=await setup({claimed:true}),profile=JSON.stringify(e.saved),garage=savedGarage(e);
 e.api.openCars();await settle();const id=e.api.state.cars[0].instanceId;
 assert.equal(all(e,'.garage-cars-owned').length,1);assert.equal(all(e,'.garage-cars-empty').length,5);
 const requests=e.requests.length;e.get('.garage-cars-owned').click();assert.equal(e.api.mode,'carDetails');assert.equal(e.requests.length,requests);
 const rows=all(e,'.garage-car-detail-field');assert.deepEqual(rows.map(row=>row.querySelector('dt').textContent),['系列','等级','功率','品质','奖牌']);
 assert.deepEqual(rows.map(row=>row.querySelector('dd').textContent),['水果系列','1','未知','入门级','0']);
 assert.equal(all(e,'.garage-car-growth-preview').length,5);assert.equal(all(e,'.garage-car-preview-image').length,5);
 assert.match(e.get('.garage-car-preview-note').textContent,/条件未知/);
 e.button('装饰').click();await settle();
 assert.equal(e.api.mode,'paint');assert.equal(all(e,'.garage-paint-empty').length,12);
 assert.equal(all(e,'.garage-paint-color').length,0);assert.equal(e.button('装饰').disabled,true);assert.equal(e.button('恢复').disabled,true);
 assert.equal(e.get('.garage-paint-page').textContent,'1/1');assert.match(e.get('.garage-paint-note').textContent,/PK 完赛 0\/1/);
 e.button('取消').click();assert.equal(e.api.mode,'carDetails');
 assert.equal(e.button('改装').disabled,false);
 {const control=e.button('研发');assert.equal(control.disabled,true);assert.match(control.title,/原规则未知/);control.click();}
 assert.equal(e.button('训练').disabled,false);assert.equal(e.button('挑战赛').disabled,false);assert.match(e.button('挑战赛').title,/单人挑战/);assert.equal(e.button('拉力赛').disabled,false);
 e.button('返回我的赛车').click();assert.equal(e.api.mode,'cars');assert.equal(e.get('.garage-cars-page').textContent,'1/1');
 assert.equal(e.api.state.selectedCarId,id);assert.equal(writes(e).length,0);assert.equal(savedGarage(e),garage);assert.equal(JSON.stringify(e.saved),profile);
});

test('seven real owned instances paginate six at a time, preserve page on detail return and do not select/clone cars on the server',async()=>{
 const e=await setup({claimed:true}),seed=replaceCars(e,7),saved=savedGarage(e);e.api.openCars();await settle();
 assert.equal(e.get('.garage-cars-page').textContent,'1/2');assert.equal(all(e,'.garage-cars-owned').length,6);assert.equal(all(e,'.garage-cars-empty').length,0);
 const requests=e.requests.length;e.button('下一页').click();assert.equal(e.get('.garage-cars-page').textContent,'2/2');assert.equal(all(e,'.garage-cars-owned').length,1);assert.equal(all(e,'.garage-cars-empty').length,5);assert.equal(e.button('下一页').disabled,true);
 assert.equal(e.get('.garage-cars-owned').dataset.instanceId,'owned-6');e.get('.garage-cars-owned').click();assert.equal(e.get('.garage-growth-title').textContent,'真实赛车 7');
 const level=all(e,'.garage-car-detail-field')[1].querySelector('dd').textContent;assert.equal(level,String(e.api.state.cars[6].level));
 e.button('返回我的赛车').click();assert.equal(e.get('.garage-cars-page').textContent,'2/2');e.button('上一页').click();assert.equal(e.get('.garage-cars-page').textContent,'1/2');
 assert.equal(e.requests.length,requests);assert.equal(writes(e).length,0);assert.equal(e.api.state.selectedCarId,seed.selectedCarId);assert.equal(savedGarage(e),saved);assert.equal(e.api.state.cars.length,7);
});

test('only explicit response fields render as original stats; unknown models never reuse apple growth previews or invent an appearance',async()=>{
 const e=await setup({claimed:true}),request=e.context.BoxAPI.request;e.context.BoxAPI.request=async(...args)=>{
  const result=await request(...args);if(args[0]==='/api/garage')Object.assign(result.garage.cars[0],{name:'<img src=x onerror=alert(1)>',id:'unknown-model',image:null,series:'已核实系列',power:0,quality:{unverified:true},medals:2});return result;
 };
 e.api.openCars();await settle();assert.equal(all(e,'.garage-cars-image').length,0);assert.equal(e.get('.garage-cars-image-unknown').textContent,'外观未知');e.get('.garage-cars-owned').click();
 assert.equal(e.get('.garage-growth-title').textContent,'<img src=x onerror=alert(1)>');assert.equal(e.get('.garage-growth-title').children.length,0);
 assert.deepEqual(all(e,'.garage-car-detail-field').map(row=>row.querySelector('dd').textContent),['已核实系列','1','0','未知','2']);
 assert.equal(all(e,'.garage-car-preview-image').length,0);assert.equal(all(e,'.garage-car-preview-unknown').length,5);assert.equal(e.get('.garage-car-detail-image-unknown').textContent,'外观未知');assert.equal(writes(e).length,0);
});

test('refresh clamps the page after real inventory shrinks; a removed detail instance cannot silently train a different owned car',async()=>{
 const e=await setup({claimed:true});replaceCars(e,13);e.api.openCars();await settle();e.button('下一页').click();e.button('下一页').click();assert.equal(e.get('.garage-cars-page').textContent,'3/3');
 const stale=e.get('.garage-cars-owned');replaceCars(e,1);await e.api.refresh();assert.equal(e.get('.garage-cars-page').textContent,'1/1');assert.equal(all(e,'.garage-cars-owned').length,1);stale.click();assert.equal(e.api.mode,'cars');
 e.get('.garage-cars-owned').click();const removed=JSON.parse(savedGarage(e));removed.cars=[];removed.selectedCarId=null;e.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(removed),'1000001');await e.api.refresh();
 assert.equal(e.api.mode,'carDetails');assert.match(e.get('.garage-car-detail-missing').textContent,/已不在你的车库/);assert.equal(e.button('训练'),undefined);assert.equal(e.button('挑战赛'),undefined);assert.equal(e.api.openCarDetails('owned-0'),false);assert.equal(writes(e).length,0);
 e.button('返回我的赛车').click();assert.equal(all(e,'.garage-cars-empty').length,6);
});

test('garage main car now opens details; training remains an explicit entry and only its actual mode submission changes the selected instance/assets',async()=>{
 const e=await setup({claimed:true});replaceCars(e,7);e.api.open();await settle();e.get('.garage-growth-car').click();assert.equal(e.api.mode,'carDetails');e.button('返回车库').click();assert.equal(e.api.mode,'garage');
 e.api.openCars();await settle();e.button('下一页').click();e.get('.garage-cars-owned').click();const before=savedGarage(e),wrenches=e.api.state.wrenches;
 e.button('训练').click();await settle();assert.equal(e.api.mode,'modes');assert.equal(e.api.state.selectedCarId,'owned-0');assert.equal(savedGarage(e),before);assert.equal(writes(e).length,0);
 e.button('训练').click();await settle();assert.equal(e.api.mode,'training');assert.equal(writes(e).length,1);assert.equal(writes(e)[0].options.body.instanceId,'owned-6');assert.equal(e.api.state.training.instanceId,'owned-6');assert.equal(e.api.state.wrenches,wrenches-15);
 e.api.openCarDetails('owned-0');assert.equal(e.button('训练').disabled,true);assert.equal(e.button('挑战赛').disabled,true);
});

test('challenge navigates to existing lesson/solo choices without starting a race; the explicit solo control retains true 200-energy behavior',async()=>{
 const e=await setup({claimed:true});e.api.openCars();await settle();e.get('.garage-cars-owned').click();const energy=e.api.state.energy;
 e.button('挑战赛').click();await settle();assert.equal(e.api.mode,'raceGuide');assert.equal(writes(e).length,0);assert.equal(e.api.state.energy,energy);assert.equal(e.api.state.race,null);
 e.button('教学比赛').click();assert.equal(e.api.mode,'raceDemo');assert.equal(writes(e).length,0);assert.equal(e.api.state.energy,energy);e.button('跳过').click();
 e.api.openCars();await settle();e.get('.garage-cars-owned').click();e.button('挑战赛').click();await settle();e.button('单人比赛').click();await settle();
 assert.equal(writes(e).length,1);assert.equal(writes(e)[0].options.body.action,'startRace');assert.equal(writes(e)[0].options.body.mode,'solo');assert.equal(e.api.state.energy,energy-200);assert.equal(e.api.mode,'race');
 e.api.openCarDetails(e.api.state.cars[0].instanceId);assert.equal(e.button('训练').disabled,true);assert.equal(e.button('挑战赛').disabled,true);
});

test('close/Escape/scene/pagehide and switched-account reads cannot reopen an old browser or retain page/detail selection',async()=>{
 for(const exit of ['close','escape','box:scenechange','box:scenechanged','pagehide']){
  const e=await setup({claimed:true});e.api.openCars();await settle();e.get('.garage-cars-owned').click();
  if(exit==='close')e.api.close();else if(exit==='escape')e.get('.garage-growth-layer').onkeydown({key:'Escape',preventDefault(){},stopPropagation(){}});else e.events[exit]();
  assert.equal(e.api.visible,false);assert.equal(e.intervals.size,0);assert.equal(e.context.document.activeElement,e.opener);assert.equal(writes(e).length,0);
 }
 const e=await setup({claimed:true});replaceCars(e,7);e.api.openCars();await settle();e.button('下一页').click();e.get('.garage-cars-owned').click();e.api.close();e.api.openCars();await settle();assert.equal(e.get('.garage-cars-page').textContent,'1/2');
 e.defer('all');e.api.openCars();const pending=e.requests.at(-1);e.adopt({account:'1000002',revision:0,coins:123,inventory:{transports:[]},outfit:{hat:'default'}});pending.resolve();await settle();assert.equal(e.api.visible,false);assert.equal(e.api.state,null);assert.equal(e.profile.coins,123);assert.equal(e.api.openCarDetails('owned-6'),false);assert.equal(writes(e).length,0);
});

test('closed or superseded GET cannot replace a later tutorial; refresh failure keeps authenticated ownership and supports retry',async()=>{
 const e=await setup({claimed:true});e.defer('all');e.api.openCars();const pending=e.requests.at(-1);e.api.openRaceTutorial();pending.resolve();await settle();assert.equal(e.api.mode,'raceDemo');assert.equal(e.api.state,null);
 e.api.close();e.defer(false);e.api.openCars();await settle();const state=e.api.state;e.defer('all');const refresh=e.api.refresh(),failed=e.requests.at(-1);failed.reject(Error('读取失败'));await refresh;
 assert.equal(e.api.mode,'cars');assert.equal(e.api.state,state);assert.equal(all(e,'.garage-cars-owned').length,1);assert.match(e.get('.garage-growth-status').textContent,/读取失败/);assert.equal(writes(e).length,0);
 e.defer(false);e.api.openCars();await settle();assert.equal(e.get('.garage-growth-status').textContent,'');assert.equal(all(e,'.garage-cars-owned').length,1);
});

test('decoration tray refreshes earned paints; preview / cancel stays local, fit once to the chosen instance, clear to original',async()=>{
 let n=0;
 const e=await setup({claimed:true,countGarageRaces:()=>n}),seed=replaceCars(e,7);
 e.api.openCars();await settle();e.button('下一页').click();e.get('.garage-cars-owned').click();n=2;
 e.button('装饰').click();await settle();assert.equal(all(e,'.garage-paint-color').length,2);assert.equal(all(e,'.garage-paint-empty').length,10);
 e.button('草莓红').click();assert.equal(e.get('.garage-paint-preview').dataset.paint,'berry');
 assert.equal(e.api.state.cars[6].paintId,undefined);assert.equal(e.button('装饰').disabled,false);
 e.button('取消').click();assert.equal(writes(e).length,0);assert.equal(e.get('.garage-car-detail-image').dataset.paint,undefined);
 e.button('装饰').click();await settle();assert.equal(e.button('装饰').disabled,true);
 e.button('海浪蓝').click();const apply=e.button('装饰');apply.click();apply.click();await settle();
 assert.equal(e.api.mode,'carDetails');assert.equal(writes(e).length,1);
 assert.equal(e.get('.garage-car-detail-image').dataset.paint,'ocean');
 assert.equal(e.api.state.cars[0].paintId,undefined);assert.equal(e.api.state.selectedCarId,seed.selectedCarId);
 e.button('返回我的赛车').click();assert.equal(e.get('.garage-cars-page').textContent,'2/2');
 assert.equal(e.get('.garage-cars-image').dataset.paint,'ocean');
 e.get('.garage-cars-owned').click();e.button('装饰').click();await settle();
 assert.equal(e.button('装饰').disabled,true);
 e.button('恢复').click();assert.equal(e.get('.garage-paint-preview').dataset.paint,undefined);
 assert.equal(e.api.state.cars[6].paintId,'ocean');
 e.button('装饰').click();await settle();
 assert.equal(e.api.mode,'carDetails');assert.equal(e.api.state.cars[6].paintId,undefined);
 assert.equal(writes(e).length,2);assert.equal(JSON.parse(savedGarage(e)).cars[6].paintId,undefined);
});

test('拉力赛：详情预览不报名，指定车辆五车同跑，按时加速，重开续赛后取成绩',async()=>{
 const e=await setup({claimed:true});replaceCars(e,2);
 e.api.openCars();await settle();all(e,'.garage-cars-owned')[1].click();e.button('拉力赛').click();await settle();
 assert.equal(e.api.mode,'rally');assert.equal(writes(e).length,0);
 assert.match(e.get('.garage-rally-info').textContent,/真实赛车 2.*200 能量/s);
 const button=e.button('确认参赛');button.click();button.click();await settle();
 assert.equal(e.api.mode,'race');assert.equal(writes(e).length,1);
 assert.equal(e.api.state.race.instanceId,'owned-1');
 assert.equal(e.api.state.energy,4800);
 assert.equal(all(e,'.garage-demo-racer').length,5);
 assert.equal(e.get('.garage-rally-bubble').hidden,true);assert.equal(e.button('查看比赛结果').disabled,true);
 e.advance(3000);const boost=e.get('.garage-rally-bubble');assert.equal(boost.hidden,false);boost.click();await settle();
 assert.deepEqual(e.api.state.race.boosts,[0]);assert.equal(e.get('.garage-rally-bubble').hidden,true);
 e.api.close();assert.equal(e.intervals.size,0);
 e.api.openRally();await settle();e.button('继续比赛').click();assert.equal(e.api.mode,'race');assert.equal(writes(e).length,2);
 e.advance(35000);assert.equal(e.button('查看比赛结果').disabled,false);
 e.button('查看比赛结果').click();await settle();assert.match(e.get('.garage-growth-race-result').textContent,/第 [1-5] 名/);
 assert.equal(e.intervals.size,0);assert.equal(e.api.state.race.status,'finished');
 assert.equal(e.api.state.energy,4800);assert.equal(e.api.state.cars[0].xp,0);
});

test('从苹果车详情查看改装；训练营两项真实奖励齐备才可装配，升级后详情与下一级同步',async()=>{
 const e=await setup({claimed:true}),account='1000001',run=body=>e.store.garageAction(account,body);
 e.api.openCars();await settle();e.get('.garage-cars-owned').click();e.button('改装').click();await settle();
 assert.equal(e.api.mode,'tune');assert.equal(e.button('确认改装').disabled,true);
 assert.equal(all(e,'.garage-tune-icon').length,5);
 const instanceId=e.api.state.cars[0].instanceId;
 const {training}=run({action:'train',instanceId,mode:'basic',lesson:true});
 e.advance(60000);run({action:'finishTraining',trainingId:training.trainingId});
 assert.equal(run({action:'claimTrainingLesson'}).garage.tuning[0].ready,false);
 const {lessonId}=run({action:'startRaceLesson'});e.advance(3600);run({action:'tapRaceBubble',lessonId});
 e.advance(2400);run({action:'claimRaceLesson',lessonId});
 e.button('返回详情').click();e.button('改装').click();await settle();
 const submit=e.button('确认改装');assert.equal(submit.disabled,false);
 submit.click();submit.click();await settle();
 assert.equal(writes(e).length,1);assert.equal(e.button('确认改装').disabled,true);
 assert.match(e.get('.garage-tune-note').textContent,/改装成功/);
 e.button('返回详情').click();assert.equal(all(e,'.garage-car-detail-field')[3].querySelector('dd').textContent,'初级');
 e.button('返回我的赛车').click();assert.equal(e.api.mode,'cars');
});

test('初级训练营仅供原车；同名其他车、冰淇淋车不借用图纸或完赛记录',async()=>{
 const e=await setup({claimed:true}),data=replaceCars(e,3);
 data.lessons={training:{receiptId:'test'},racing:{receiptId:'test2'}};
 data.cars[1].researchJobId='test-car';data.cars[2].id='41000099';data.cars[2].diagramTier=0;
 e.db.prepare('UPDATE garage_state SET data=? WHERE account=?').run(JSON.stringify(data),'1000001');
 const {tuning}=e.store.getGarage('1000001').garage;
 assert.deepEqual(tuning.map(p=>p.parts.filter(part=>part.source).length),[5,0,1]);
});

test('小车挑战赛：七个格子、详情带车、手动确认、断开续赛和首战后解锁',async()=>{
 const e=await setup({claimed:true});replaceCars(e,2);
 e.api.openCars();await settle();all(e,'.garage-cars-owned')[1].click();
 e.button('挑战赛').click();await settle();e.button('挑战对手').click();await settle();
 assert.equal(e.api.mode,'challenge');assert.equal(writes(e).length,0);
 assert.match(e.get('.garage-challenge-board').textContent,/真实赛车 2.*200 能量/);
 const slots=all(e,'.garage-challenge-card');assert.equal(slots.length,7);
 assert.equal(slots.filter(c=>c.disabled).length,6);slots[1].click();
 assert.equal(writes(e).length,0);
 const start=e.button('挑战烦不怕');start.click();start.click();await settle();
 assert.equal(e.api.mode,'race');assert.equal(writes(e).length,1);
 assert.equal(e.api.state.race.mode,'challenge');assert.equal(e.api.state.race.instanceId,'owned-1');
 assert.equal(e.get('.garage-challenge-tag').textContent,'烦不怕');
 e.advance(3000);e.get('.garage-rally-bubble').click();await settle();
 e.api.close();assert.equal(e.intervals.size,0);e.api.openChallenge();await settle();
 e.button('继续比赛').click();assert.equal(e.api.mode,'race');assert.equal(writes(e).length,2);
 e.advance(8000);e.get('.garage-rally-bubble').click();await settle();
 e.advance(30000);e.button('查看比赛结果').click();await settle();
 assert.match(e.get('.garage-challenge-best').textContent,/解锁阿瓜/);
 assert.equal(e.api.state.energy,4800);assert.equal(e.api.state.cars[0].xp,0);
 e.button('选择对手').click();await settle();
 assert.equal(all(e,'.garage-challenge-card').filter(c=>c.disabled).length,5);
 assert.ok(e.button('挑战阿瓜'));assert.equal(e.intervals.size,0);
 all(e,'.garage-challenge-card')[0].click();assert.ok(e.button('挑战烦不怕'));assert.equal(writes(e).length,4);
});

test('梦境寻宝 · 仅展示与这场比赛对应的碎片，点回城只导航，过期按钮不再响应',async()=>{
 for(const kind of ['ok','miss','old','invalid','legacy']){
  const e=await setup({claimed:true}),w=e.context;
  let visits=0;w.BoxGame={visitDreamMap(){visits++;}};
  const request=w.BoxAPI.request;
  w.BoxAPI.request=async(url,options)=>{
   const response=await request(url,options);
   if(options?.body?.action==='finishRace'&&kind!=='legacy'){
    const r=response.garage.race;
    r.mapDrop={source:'race',sourceId:kind==='old'?'old':r.raceId,attempt:kind==='miss'?4:1,
     amount:kind==='miss'?0:kind==='invalid'?99:1,pieces:1,time:r.endedAt};
   }
   return response;
  };
  e.api.openChallenge();await settle();
  e.button('挑战烦不怕').click();await settle();
  e.advance(42000);e.button('查看比赛结果').click();await settle();
  const link=e.get('.garage-map-link');
  if(['ok','miss'].includes(kind)){
   assert.match(link.textContent,kind==='miss'?/未掉落/:/藏宝图碎片 \+1/);
   link.click();link.click();assert.equal(visits,1);
  }else assert.ok(!link);
  assert.equal(writes(e).length,2);e.api.close();e.db.close();
 }
});

test('七组赛程可浏览锁位，确认扣三把扳手，刷新续赛后自动选中下一关',async()=>{
 const e=await setup({claimed:true});replaceCars(e,2);
 e.api.openCars();await settle();all(e,'.garage-cars-owned')[1].click();
 e.button('挑战赛').click();await settle();e.button('七组赛程').click();await settle();
 const cups=()=>all(e,'.garage-course-cup'),legs=()=>all(e,'.garage-course-leg');
 assert.equal(cups().length,7);assert.equal(legs().length,6);
 cups()[6].click();assert.ok(e.button('参加赛程').disabled);
 cups()[0].click();legs()[2].click();assert.ok(e.button('参加赛程').disabled);
 legs()[0].click();assert.equal(writes(e).length,0);
 const join=e.button('参加赛程');join.click();join.click();await settle();
 assert.equal(writes(e).length,1);assert.equal(e.api.state.race.instanceId,'owned-1');
 assert.equal(e.api.state.wrenches,27);
 e.advance(3000);e.get('.garage-rally-bubble').click();await settle();
 e.api.close();e.api.openChallenge();await settle();e.button('七组赛程').click();
 e.button('继续比赛').click();assert.equal(e.api.mode,'race');
 e.advance(8000);e.get('.garage-rally-bubble').click();await settle();
 e.advance(30000);e.button('查看比赛结果').click();await settle();
 assert.match(e.get('.garage-challenge-best').textContent,/已开启下一赛程/);
 assert.equal(e.api.state.energy,5050);assert.equal(e.api.state.cars[0].xp,0);
 e.button('回到赛程').click();await settle();
 assert.equal(legs()[1].getAttribute('aria-pressed'),'true');
 assert.match(legs()[0].textContent,/已夺冠/);
 e.button('自由挑战').click();assert.equal(all(e,'.garage-challenge-card').filter(c=>c.disabled).length,6);
});

test('拾取与加速互不占用，跳过需要二次确认，取消及刷新保留途中收入',async()=>{
 const e=await setup({claimed:true});
 e.api.openChallenge();await settle();e.button('七组赛程').click();e.button('参加赛程').click();await settle();
 const picks=()=>all(e,'.garage-road-pick');
 assert.ok(picks().every(el=>el.hidden));e.advance(4100);
 assert.ok(!picks()[0].hidden);assert.ok(!e.get('.garage-rally-bubble').hidden);
 const item=picks()[0];item.click();item.click();await settle();
 assert.equal(writes(e).length,2);assert.ok(picks()[0].hidden);
 assert.equal(e.api.state.energy,5000);assert.ok(e.api.state.race.road.slots[0].caught);
 e.button('跳过动画').click();e.button('继续比赛').click();assert.equal(writes(e).length,2);
 e.api.close();e.api.openChallenge();await settle();e.button('七组赛程').click();e.button('继续比赛').click();
 assert.ok(picks()[0].hidden);
 e.button('跳过动画').click();
 const ok=e.button('确认跳过');ok.click();ok.click();await settle();
 assert.equal(writes(e).length,3);assert.equal(e.api.state.race.reward.pickupEnergy,0);
 assert.match(e.get('.garage-road-result').textContent,/已跳过/);
 e.button('回到赛程').click();await settle();e.button('参加赛程').click();await settle();
 e.advance(4100);picks()[0].click();await settle();e.button('跳过动画').click();
 e.advance(38000);assert.ok(!e.get('.garage-road-dialog'));assert.ok(e.button('跳过动画').hidden);
 e.button('查看比赛结果').click();await settle();
 assert.match(e.get('.garage-road-result').textContent,/途中拾取/);
 assert.ok(e.api.state.race.reward.pickupEnergy>=5);
 e.api.close();e.db.close();
});

test('拉力赛分站只预览不扣费，换页查看等级和奖额，恢复同一车辆并回到参赛站点',async()=>{
 const e=await setup({claimed:true});replaceCars(e,2);
 e.api.openCars();await settle();all(e,'.garage-cars-owned')[1].click();
 e.button('拉力赛').click();await settle();e.button('分站赛').click();await settle();
 const tabs=()=>all(e,'.garage-station-tab'),cards=()=>all(e,'.garage-station-card');
 assert.equal(tabs().length,4);assert.equal(cards().length,5);
 for(let i=0;i<4;i++){
  tabs()[i].click();
  cards().forEach((item,n)=>{
   all(e,'.garage-station-card')[n].click();
   assert.match(e.get('.garage-station-scene').textContent,new RegExp('第 '+(i*5+n+1)+' 站'));
  });
 }
 assert.ok(e.button('参加分站').disabled);assert.equal(writes(e).length,0);
 tabs()[0].click();cards()[1].click();
 assert.match(e.get('.garage-station-prize').textContent,/能量 \+85/);
 const join=e.button('参加分站');join.click();join.click();await settle();
 assert.equal(e.api.state.race.station.stop,2);assert.equal(e.api.state.race.instanceId,'owned-1');
 assert.equal(e.api.state.wrenches,25);assert.equal(e.api.state.energy,5000);
 e.api.close();e.api.openRally();await settle();e.button('继续比赛').click();
 assert.equal(writes(e).length,1);assert.match(e.get('.garage-rally-lap').textContent,/BOX乐园/);
 for(const wait of [3000,7800,7800]){e.advance(wait);e.get('.garage-rally-bubble').click();await settle();}
 e.advance(24000);e.button('查看比赛结果').click();await settle();
 assert.match(e.get('.garage-station-best').textContent,/首次夺冠/);
 assert.equal(e.api.state.energy,5085);assert.equal(e.api.state.cars[0].xp,0);
 e.button('回到分站').click();await settle();
 assert.equal(cards()[1].getAttribute('aria-pressed'),'true');assert.match(cards()[1].textContent,/已夺冠/);
 e.button('返回报名').click();await settle();
 assert.match(e.get('.garage-rally-info').textContent,/真实赛车 2.*200 能量/s);
 e.api.close();e.db.close();
});

test('成长上限 · 轻触和键盘经验条只显示当前等级差值，满级不再提示升级',async()=>{
 const e=await setup({claimed:true}),id=e.store.getGarage(e.profile.account).garage.cars[0].instanceId;
 for(const [xp,copy,width] of [[0,'升到 2 级还需 100 经验','0%'],[60,'升到 2 级还需 40 经验','60%'],
  [30000,'升到 26 级还需 2500 经验','0%'],[495210,'小车已满 100 级','100%']]){
  e.db.prepare("UPDATE garage_state SET data=json_set(data,'$.cars[0].xp',?) WHERE account=?").run(xp,e.profile.account);
  e.api.openCars();await settle();e.api.openCarDetails(id);
  const bar=e.get('.garage-car-experience');
  assert.equal(bar.getAttribute('aria-label'),copy);
  assert.equal(e.get('.garage-car-experience-fill').style.width,width);
  bar.click();assert.equal(bar.getAttribute('aria-expanded'),'true');
  assert.equal(e.get('.garage-car-experience-hint').textContent,copy);
  bar.click();assert.equal(bar.getAttribute('aria-expanded'),'false');
  assert.equal(writes(e).length,0);
  e.api.close();
 }
});
