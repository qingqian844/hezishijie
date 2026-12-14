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
