'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const counter=require('./helpers/scene-counter.cjs');
const {createMissionCraftHarness,initialProfile,missionState,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const route=['rune','borrow','fade','panda','mayor','crystal','teacher','book','brew'];
const scenes=['1','1','1','treeHouse','townHall','treeHouse','6','6','mouth'];
function view(step,scene=scenes[step]||'mouth',ids=[],extra={}){
  const {account,server}=initialProfile(),revision=100+step;
  const history=route.slice(0,step).map((action,i)=>({action,scene:scenes[i],server,at:1700000000000+i}));
  const cost=step===9?{id:'12033',count:1,before:2,after:1}:null;
  const profile={...initialProfile(),scene,revision,colourStory:{step},inventory:{items:[],caps:[],gems:ids.map(id=>[id])},...extra};
  return {profile,story:{account,server,scene,step,done:step===9,ticket:profile.revision.toString(16).padStart(32,'0'),
    held:ids.filter(id=>['12033',12033,'6',6].includes(id)).length,history,cost}};
}
async function open(...args){
  const start=view(...args),e=counter('colour',start.story.scene,'',{},clone(start.profile));
  assert.equal(e.requests[0].url,'/api/colour-story');
  assert.equal(e.requests[0].method,'GET');
  await e.reply(start);return e;
}
function receipt(e,next,replayed=false){
  const {action,step,requestId,ticket}=e.requests.at(-1).body;
  return {...next,replayed,receipt:{...next.story.history[step],action,step:step+1,requestId,ticket,
    cost:step===8?{...next.story.cost}:null}};
}
function press(e,label){
  const b=e.btn(label);
  assert.ok(b,label);assert.ok(!b.disabled,label);b.click();return b;
}
function read(e){return e.elements.filter(x=>x.isConnected).map(x=>x.textContent).join('\n');}
function checkTrip(e,destination){
  const {account,scene,server}=e.owner;
  assert.deepEqual(clone(e.messages),[{type:'box-world:journey-go',rule:'colour',destination,target:{account,scene,server}}]);
  assert.equal(e.requests.length,1);
}

test('第三页末项只打开手记，换书后旧入口失效，不更改已接的公民任务',async t=>{
  const e=await createMissionCraftHarness({withCraft:false,profile:{...initialProfile(),colourStory:{step:5}}});
  t.after(()=>e.pagehide());
  const opened=[];e.context.BoxGame.openColour=()=>opened.push('colour');
  e.missions.open();await settle();e.ack(e.requests.at(-1),missionState());await settle();
  const before=clone(e.missions.state),count=e.calls.length;
  e.button('剧情任务').click();e.button('下一页剧情').click();e.button('下一页剧情').click();
  e.button('黑白的盒子世界').click();assert.equal(e.get('.tale-picture').src,'canvas/colour/book.svg');
  assert.equal(e.button('黑白的盒子世界').children.at(-1).textContent,'两章手记 · 5/9');
  const stale=e.button('查看手册');e.button('帮助中心').click();stale.click();assert.deepEqual(opened,[]);
  e.button('黑白的盒子世界').click();const now=e.button('查看手册');now.click();now.click();
  assert.deepEqual(opened,['colour']);assert.equal(e.calls.length,count);assert.deepEqual(clone(e.missions.state),before);
});

test('第一章每幕单独记录，翻页和回顾不扣石，第三幕过后才褪色',async()=>{
  const ids=[6,'12027'],e=await open(0,'1',ids);
  const labels=['追到魔法树屋','翻到龙嘴那一页','看世界褪色'];
  for(const [step,label] of labels.entries()){
    const b=press(e,label);b.click();
    assert.equal(e.pending.length,1);
    const req=e.requests.at(-1);
    assert.equal(req.url,'/api/colour-story/action');assert.equal(req.method,'POST');
    assert.equal(req.adoptProfile,false);assert.match(req.body.requestId,/^[a-zA-Z0-9_-]{12,80}$/);
    assert.deepEqual(clone(req.body),{step,action:route[step],ticket:view(step).story.ticket,requestId:req.body.requestId,confirmed:true});
    await e.reply(receipt(e,view(step+1,'1',ids)));b.click();
    assert.equal(e.owner.colourStory.step,step+1);
    assert.deepEqual(e.owner.inventory.gems,[[6],['12027']]);assert.equal(e.requests.length,step+2);
  }
  assert.ok(e.elements.some(b=>b.isConnected&&b.className.includes('grey fading')));
  press(e,'回顾借书');press(e,'下一幕');assert.match(read(e),/十颗宝石.*十天十夜/);
  press(e,'继续故事');assert.equal(e.requests.length,4);
  const go=press(e,'去魔法树屋');go.click();assert.equal(e.messages.length,1);assert.equal(e.messages[0].destination,'treeHouse');
});

test('第二章按场景找人，水晶球和会动的书先查看再确认，旧图不能越步',async()=>{
  const labels=['记下药水的时效','记下市长的回答','认出兔子怪','记下金字塔的线索','记下解咒配方'];
  const trips=['去魔法树屋','去议事厅','去魔法树屋','去吐哈拉沙漠','去吐哈拉沙漠'];
  for(const [i,label] of labels.entries()){
    const step=i+3,place=scenes[step];
    const away=await open(step,'1');
    assert.ok(!away.btn(label));press(away,trips[i]);checkTrip(away,place);
    const e=await open(step);
    const find=({5:'看水晶球',7:'找到魔法书'})[step];
    if(find){
      assert.ok(!e.btn(label));
      const old=press(e,find);old.click();assert.ok(!e.btn(find));
      assert.equal(e.requests.length,1);assert.equal(e.adopted.length,0);
    }
    assert.match(read(e),[/三天/,/从没/,/兔子怪/,/金字塔/,/十二种宝石/][i]);
    const b=press(e,label);assert.equal(e.requests.at(-1).body.action,route[step]);
    await e.reply(receipt(e,view(step+1,place)));b.click();
    assert.equal(e.requests.length,2);assert.equal(e.owner.colourStory.step,step+1);
  }
});

test('三种矿场位置、旧编号和登顶路线按实物引路，坐船、作客时不发动作',async()=>{
  for(const [scene,label] of [['1','去花生星球'],['peanutplanet','去矿场入口'],['peanutmine','回矿场挖矿']]){
    const e=await open(8,scene,[12,'12027','06']);
    assert.ok(!e.btn('放入尖晶石'));assert.match(read(e),/持有 0 颗/);
    press(e,label);checkTrip(e,'mine');
  }
  for(const [scene,label,hat] of [['4','去码头乘船'],['matou','回码头乘船'],['beach','上恐龙岛'],
    ['dinosaur','去沉睡器变身'],['dinosaur','去恐龙丛林','10110'],['forest','挑战登上龙嘴']]){
    const e=await open(8,scene,[6,'6','12033',12033],{outfit:{hat}});
    assert.match(read(e),/持有 4 颗/);assert.ok(!e.btn('放入尖晶石'));
    press(e,label);checkTrip(e,'mouth');
  }
  for(const [scene,p] of [['dada',{}],['divingroom',{}],['home',{visitOwner:'2222222'}],['team',{visitTeamId:7}]]){
    const e=await open(8,scene,[6],p);
    assert.ok(!e.btn('去码头乘船'));assert.ok(!e.btn('放入尖晶石'));
    press(e,'回顾借书');press(e,'继续故事');press(e,'返回场景');
    assert.equal(e.requests.length,1);assert.equal(e.messages[0].type,'box-world-close-game');
  }
});

test('龙嘴确认可取消，背包变动后重读，售出最后一颗便不能提炼',async()=>{
  const e=await open(8,'mouth',[6]);
  press(e,'放入尖晶石');assert.match(read(e),/从 1 颗变为 0 颗/);
  const old=e.btn('确定');press(e,'再想想');old.click();assert.equal(e.requests.length,1);
  press(e,'放入尖晶石');
  const stale=e.btn('确定');
  e.owner.inventory.gems=[];e.owner.revision++;e.events['box:profile']();
  assert.equal(e.requests.length,1);
  e.events.keydown({key:'Escape',preventDefault(){}});
  stale.click();assert.equal(e.requests.at(-1).method,'GET');
  await e.reply(view(8,'mouth',[],{revision:e.owner.revision}));
  assert.match(read(e),/持有 0 颗/);assert.ok(!e.btn('放入尖晶石'));assert.equal(e.adopted.length,0);
  press(e,'去花生星球');assert.equal(e.messages[0].destination,'mine');
});

test('龙嘴只交 12033 一颗，重复点击只发一次，复色和翻页不再扣石',async()=>{
  const e=await open(8,'mouth',[6,'12033','12027']);
  press(e,'放入尖晶石');assert.match(read(e),/本机设定.*旧库存.*1 颗尖晶石/);
  const b=press(e,'确定');b.click();assert.equal(e.pending.length,1);
  const data=e.requests.at(-1).body;
  assert.deepEqual(clone(data),{step:8,action:'brew',ticket:view(8).story.ticket,requestId:data.requestId,
    confirmed:true,itemId:'12033',quantity:1});
  await e.reply(receipt(e,view(9,'mouth',['12033','12027'])));
  assert.deepEqual(e.owner.inventory.gems,[['12033'],['12027']]);assert.match(read(e),/颜色回来啦/);
  press(e,'重看复色');press(e,'从头回顾');press(e,'回顾提炼');
  assert.match(read(e),/2 → 1 颗/);assert.ok(!e.btn('放入尖晶石'));
  press(e,'回到结局');assert.equal(e.requests.length,2);assert.equal(e.adopted.length,1);
});

test('断线核对只重发原单，按原用量显示，允许查单时库存或剧情已有变化',async()=>{
  for(const step of [0,8]){
    const e=await open(step,scenes[step],[6,'12033']);
    if(step){press(e,'放入尖晶石');press(e,'确定');}else press(e,'追到魔法树屋');
    const original=clone(e.requests.at(-1).body);
    e.pending.shift().reject(new Error('断线'));await settle();
    e.owner.revision++;e.events['box:profile']();
    press(e,'核对收据');assert.deepEqual(clone(e.requests.at(-1).body),original);
    await e.reply(receipt(e,view(9,scenes[step],[],{revision:120}),true));
    assert.equal(e.owner.colourStory.step,9);assert.deepEqual(e.owner.inventory.gems,[]);
    assert.match(read(e),/2 → 1 颗/);assert.match(read(e),/没有再次扣除/);
  }
});

test('服务器拒绝旧票时不重试扣石，刷新后按最新背包重新选择',async()=>{
  const e=await open(8,'mouth',[6]);
  press(e,'放入尖晶石');press(e,'确定');
  e.pending.shift().reject(Object.assign(new Error('背包有变化'),{status:409,code:'COLOUR_STALE'}));await settle();
  assert.ok(!e.btn('核对收据'));assert.match(read(e),/背包有变化/);
  press(e,'刷新');assert.equal(e.requests.at(-1).method,'GET');
  await e.reply(view(8,'mouth',[],{revision:120}));assert.ok(!e.btn('放入尖晶石'));
  assert.equal(e.adopted.length,0);
});

test('错房间、串号、少线索、错误用量和不符的回执一律不带回主场景',async()=>{
  for(const corrupt of [
    r=>{r.story.account='1111111';},r=>{r.profile.scene='treeHouse';},
    r=>{r.story.history[7].scene='pyramid';},r=>{r.story.history.pop();},r=>{r.story.history[5].action='teacher';},
    r=>{r.profile.colourStory.step=7;},r=>{r.story.held=0;},r=>{r.story.cost.id='12027';},
    r=>{r.receipt.ticket=r.story.ticket;},r=>{r.receipt.requestId='xxxxxxxxxxxx';},
    r=>{r.receipt.at++;},r=>{r.receipt.cost.count=2;},r=>{r.receipt.server++;},
    r=>{r.receipt.cost=r.story.cost={id:'12033',count:1,before:3,after:2};r.replayed=true;}
  ]){
    const e=await open(8,'mouth',[6,'12033']);press(e,'放入尖晶石');press(e,'确定');
    const reply=receipt(e,view(9,'mouth',['12033']));corrupt(reply);await e.reply(reply);
    assert.equal(e.adopted.length,0);assert.equal(e.owner.colourStory.step,8);
    assert.match(read(e),/没有核对上/);assert.ok(e.btn('刷新'));
  }
});

test('换站、换人或关闭后不采用迟到的回执，出发按钮也不能越站',async()=>{
  for(const change of [
    e=>{e.owner.server++;},e=>{e.owner.account='9999999';},
    e=>{e.root.parent.BoxScenes.current='4';},e=>e.events.pagehide()
  ]){
    const e=await open(8,'mouth',[6,6]);press(e,'放入尖晶石');press(e,'确定');
    change(e);await e.reply(receipt(e,view(9,'mouth',[6])));
    assert.equal(e.adopted.length,0);assert.equal(e.owner.colourStory.step,8);
    const from=await open(3,'1');change(from);from.btn('去魔法树屋').click();assert.equal(from.messages.length,0);
  }
});
