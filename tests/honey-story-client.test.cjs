'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const counter=require('./helpers/scene-counter.cjs');
const {createMissionCraftHarness,initialProfile,missionState,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const actions=['enroll','agree','finish'],labels=['接取任务','答应地瓜','向地瓜回报'];
const stockRows=[['蜂蜜',12139,3],['蜂蜜','12139',3,21],['蜂蜜','12139',3,0],['蜂蜜','12139',3,'5'],['果实','12108',3,11]];
function view(step,{scene='square',progress=step===3?100:0,day=20123,today=0,stock=22,bee='bee',wearing=true,
  items=stockRows,caps=bee?[[bee]]:[],extra={}}={}){
  const profile={...initialProfile(),scene,revision:200+step,coins:77,inventory:{items:clone(items),caps:clone(caps)},
    outfit:{hat:wearing?bee:'normal'},...(step?{honeyStory:{step}}:{}),...extra};
  const {account,server}=profile;
  const history=actions.slice(0,step).map((action,i)=>({action,scene:i?'square':'4',server,at:1700000000000+i}));
  return {profile,honey:{account,server,scene,step,day,goal:100,dailyLimit:10,today,progress,stock,bee,wearing,
    ready:step===2&&progress===100,done:step===3,history,ticket:profile.revision.toString(16).padStart(32,'0')}};
}
async function open(step,options={},hash=''){
  const data=view(step,options),e=counter('honey',data.profile.scene,hash,{},clone(data.profile));
  assert.equal(e.requests[0].url,'/api/honey-story');assert.equal(e.requests[0].method,'GET');
  await e.reply(data);return e;
}
function receipt(e,data,replayed=false){
  const {step,requestId,ticket}=e.requests.at(-1).body;
  return {...data,replayed,receipt:{...data.honey.history[step],step:step+1,ticket,requestId}};
}
const read=e=>e.elements.filter(x=>x.isConnected).map(x=>x.textContent).join('\n');
function press(e,label){
  const b=e.btn(label);assert.ok(b,label+' | '+e.byId('hint').textContent);assert.ok(!b.disabled);b.click();return b;
}
function trip(e,label,destination){
  const {account,scene,server}=e.owner,count=e.requests.length;
  press(e,label).click();assert.equal(e.requests.length,count);
  assert.deepEqual(clone(e.messages),[{type:'box-world:journey-go',rule:'honey',destination,target:{account,scene,server}}]);
}

test('每日任务从公民或剧情页都能打开，不更改正在做的公民任务，旧入口失效',async t=>{
  const e=await createMissionCraftHarness({withCraft:false,profile:initialProfile()});
  t.after(()=>e.pagehide());let n=0;e.context.BoxGame.openHoney=()=>n++;e.context.BoxGame.openSeal=()=>{};
  e.missions.open();await settle();e.ack(e.requests.at(-1),missionState());await settle();
  const before=clone(e.missions.state),count=e.calls.length,old=e.button('每日任务');
  e.button('剧情任务').click();old.click();assert.equal(n,0);
  const active=e.button('每日任务');active.click();active.click();
  assert.equal(n,1);assert.equal(e.calls.length,count);assert.deepEqual(clone(e.missions.state),before);
});

test('蜂蜜的诱惑 · 接取、答应与回报各自确认。库存和任务计数独立，完成后只回顾',async()=>{
  for(const [step,label] of labels.entries()){
    const options={scene:step?'square':'4',today:8,progress:step===2?100:0};
    const e=await open(step,options,step?'#yambean':'');
    assert.match(read(e),/背包蜂蜜 22 瓶/);assert.equal(e.adopted.length,0);
    const old=press(e,label);old.click();assert.equal(e.pending.length,1);
    const req=e.requests.at(-1),requestId=req.body.requestId;
    assert.equal(req.method,'POST');assert.equal(req.url,'/api/honey-story/action');assert.equal(req.adoptProfile,false);
    assert.match(requestId,/^[-A-Za-z0-9_]{12,80}$/);
    assert.deepEqual(clone(req.body),{action:actions[step],step,ticket:view(step).honey.ticket,confirmed:true,requestId});
    await e.reply(receipt(e,view(step+1,options)));old.click();
    assert.equal(e.requests.length,2);assert.equal(e.adopted.length,1);assert.equal(e.owner.honeyStory.step,step+1);
    assert.deepEqual(e.owner.inventory.items,stockRows);assert.equal(e.owner.coins,77);
    if(!step)trip(e,'去找地瓜','yambean');
    else if(step===1){assert.match(read(e),/新采 0 \/ 100/);trip(e,'找朋友','friends');}
    else{
      assert.match(read(e),/集齐啦/);assert.ok(!e.btn(labels[0]));assert.ok(!e.btn(labels[2]));
      press(e,'查看记录');assert.match(read(e),/完成任务/);assert.match(read(e),/答应地瓜/);
      press(e,'返回任务');assert.equal(e.requests.length,2);
    }
  }
});

test('蜂蜜的诱惑 · 任务书不能替代广场地瓜，私人场景不能新接，朋友院内可以主动回院子',async()=>{
  for(const scene of ['home','homeEarly','farm','garage','spiritRoom','strawberry1','bear1','garden1','mushroom1',
    'story1act1','tang','hmos','spriteTrial','trialFire','trialWood','trialWater','trialThunder','trialCave','dada','divingroom']){
    const e=await open(0,{scene});assert.ok(!e.btn(labels[0]),scene);assert.equal(e.requests.length,1);
  }
  for(const extra of [{visitOwner:initialProfile().account},{visitTeamId:3}])assert.ok(!(await open(0,{extra})).btn(labels[0]));
  for(const n of [1,2]){
    const e=await open(n,{progress:n===1?0:100});assert.ok(!e.btn(labels[n]));trip(e,'去找地瓜','yambean');
    const fake=await open(n,{scene:'home',progress:n===1?0:100},'#yambean');
    assert.ok(!fake.btn(labels[n]));
  }
  const home=await open(2,{scene:'home',extra:{visitOwner:'3173129'}});
  assert.doesNotMatch(read(home),/3173129/);assert.match(read(home),/为小花授粉/);
  press(home,'回院子授粉');assert.equal(home.requests.length,1);assert.equal(home.messages[0].type,'box-world-close-game');
});

test('蜂蜜的诱惑 · 蜂帽两种编号、买进蜂蜜、蜂王卡消耗都不会增加或重置任务进度',async()=>{
  for(const bee of ['','10112','bee']){
    const e=await open(2,{bee,wearing:false});assert.ok(!e.btn('找朋友'));trip(e,'去找蜜蜂孵化器','bee');
  }
  const e=await open(2,{progress:44,bee:'10112',caps:[[10112],['bee']],extra:{outfit:{hat:'bee'}}});
  assert.match(read(e),/还差 56 瓶/);assert.ok(e.btn('找朋友'));
  for(const stock of [207,0]){
    const items=stock?[['蜂蜜','12139',3,stock]]:[['蜂王卡','16029',3,1]];
    e.owner.inventory.items=items;e.owner.revision++;e.events['box:profile']();
    assert.equal(e.requests.at(-1).method,'GET');
    await e.reply(view(2,{progress:44,items,stock,extra:{revision:e.owner.revision}}));
    assert.match(read(e),/新采 44 \/ 100/);assert.match(read(e),new RegExp('背包蜂蜜 '+stock+' 瓶'));
  }
  assert.equal(e.adopted.length,0);trip(e,'找朋友','friends');
});

test('蜂蜜的诱惑 · 当日十家已满，跨日保留九十九瓶，满百且背包为空也能回报',async()=>{
  const e=await open(2,{progress:99,today:10},'#yambean');
  assert.ok(!e.btn('找朋友'));assert.ok(!e.btn('向地瓜回报'));assert.match(read(e),/今天已帮满 10 家/);
  press(e,'刷新');await e.reply(view(2,{progress:99,today:0,day:20124}));
  assert.match(read(e),/还差 1 瓶/);assert.ok(e.btn('找朋友'));
  const opts={progress:100,today:1,day:20124,items:[],stock:0,bee:'',wearing:false};
  press(e,'刷新');await e.reply(view(2,opts));assert.equal(e.adopted.length,0);
  assert.match(read(e),/背包蜂蜜 0 瓶/);assert.ok(!e.btn('找朋友'));
  press(e,'向地瓜回报');await e.reply(receipt(e,view(3,opts)));
  assert.equal(e.owner.honeyStory.step,3);assert.deepEqual(e.owner.inventory.items,[]);
  assert.equal(e.requests.filter(r=>r.method==='POST').length,1);
});

test('蜂蜜的诱惑 · 旧确认票过期只重读。断线核对保留原单和最新余额、进度',async()=>{
  const stale=await open(1,{},'#yambean');press(stale,'答应地瓜');
  stale.pending.shift().reject(Object.assign(new Error('采蜜记录有变化'),{status:409,code:'HONEY_STORY_STALE'}));await settle();
  assert.ok(!stale.btn('核对收据'));press(stale,'刷新');await stale.reply(view(1,{today:3}));
  assert.match(read(stale),/新采 0 \/ 100/);assert.ok(stale.btn('答应地瓜'));
  assert.equal(stale.requests.filter(r=>r.method==='POST').length,1);
  const e=await open(1,{},'#yambean');press(e,'答应地瓜');
  const original=clone(e.requests.at(-1).body);
  e.pending.shift().reject(new Error('失去连接'));await settle();
  e.owner.revision++;e.owner.inventory.items=[];e.events['box:profile']();
  press(e,'核对收据');assert.deepEqual(clone(e.requests.at(-1).body),original);
  const data=view(3,{stock:0,items:[],extra:{revision:211,coins:113}});
  await e.reply(receipt(e,data,true));
  assert.equal(e.owner.coins,113);assert.equal(e.owner.honeyStory.step,3);
  assert.match(read(e),/原收据已核对/);assert.match(read(e),/新采 100 \/ 100/);
});

test('蜂蜜的诱惑 · 不接收串号、错票、提前达标、虚构采集或背包不符的结果',async()=>{
  for(const wrong of [
    d=>d.honey.account='7771000',d=>d.honey.scene='4',d=>d.honey.server++,d=>d.profile.honeyStory.step=3,
    d=>d.honey.stock++,d=>d.honey.today=11,d=>d.honey.dailyLimit=100,d=>d.honey.day=0.5,
    d=>d.honey.bee='10112',d=>d.honey.wearing=false,d=>d.honey.goal=50,d=>d.honey.progress=1,
    d=>d.honey.ready=true,d=>d.honey.done=true,d=>d.honey.history[0].scene='home',
    d=>d.honey.history[1].scene='4',d=>d.honey.history.pop(),d=>d.honey.history[1].action='finish',
    d=>d.receipt.requestId='other_request_id',d=>d.receipt.ticket=d.honey.ticket,d=>d.receipt.step++,
    d=>d.receipt.at++,d=>d.receipt.server++,d=>d.receipt.scene='4'
  ]){
    const e=await open(1,{},'#yambean');press(e,'答应地瓜');const result=receipt(e,view(2));wrong(result);await e.reply(result);
    assert.equal(e.adopted.length,0);assert.match(read(e),/没有核对上/);
  }
  const e=await open(2,{progress:100},'#yambean');press(e,'向地瓜回报');
  await e.reply(receipt(e,view(3,{progress:99})));assert.equal(e.adopted.length,0);
  for(const change of [{scene:'4'},{account:'8110998'},{server:17}]){
    const page=await open(1,{},'#yambean');press(page,'答应地瓜');
    Object.assign(page.owner,change);page.events['box:profile']();
    await page.reply(receipt(page,view(2)));assert.equal(page.adopted.length,0);
  }
});
