'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const counter=require('./helpers/scene-counter.cjs');
const {createMissionCraftHarness,initialProfile,missionState,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const order=['announce','meet','panda','flower','giveFlower','nest','kela',...Array(5).fill('leaf'),'giveLeaves','visit','buy','mirror'];
const places=['ballRoom','4','treeHouse','mouth','treeHouse','treeHouse','5',...Array(5).fill('ranch'),'treeHouse','5','mall','5','5'];
const labels=['帮咪咪宣传','答应帮忙','记下跳跃花','摘下跳跃花','把花交给 Panda 神','去帮它做窝',
  '记下牧场的位置',...Array(5).fill('收下这片叶'),'交出五片树叶','记下镜子的心愿','买镜子 · 50 盒币','递出镜子'];
function view(step,scene=places[step],ready=false,extra={}){
  const profile={...initialProfile(),scene,coins:step<15?77:27,revision:100+step,caterpillar:{step},
    inventory:{caps:[['10033']],items:[['幼毛虫','71000014',3]],gems:[[6]]},outfit:{hat:'shark'},...extra};
  const {account,server}=profile;
  const history=order.slice(0,step).map((action,i)=>({action,scene:places[i],server,at:1700000000000+i}));
  const story={account,server,scene,step,done:step===16,ticket:profile.revision.toString(16).padStart(32,'0'),
    flower:step===4,mirror:step===15,leaves:step>=8&&step<=12?step-7:0,leafReady:ready,
    history,cost:step>=15?{currency:'coins',price:50,before:77,after:27}:null};
  return {profile,story};
}
async function open(...args){
  const data=view(...args);
  const e=counter('caterpillar',data.story.scene,'',{},clone(data.profile));
  assert.equal(e.requests[0].url,'/api/caterpillar');assert.equal(e.requests[0].method,'GET');
  await e.reply(data);return e;
}
function reply(e,data,replayed=false){
  const {step,ticket,requestId}=e.requests.at(-1).body;
  return {...data,replayed,receipt:{...data.story.history[step],step:step+1,ticket,requestId,cost:step===14?{...data.story.cost}:null}};
}
function press(e,label){
  const b=e.btn(label);assert.ok(b,label+' | '+e.byId('hint').textContent);assert.ok(!b.disabled,label);b.click();return b;
}
const read=e=>e.elements.filter(x=>x.isConnected).map(x=>x.textContent).join('\n');
function trip(e,label,destination){
  const {account,server,scene}=e.owner,count=e.requests.length;
  const b=press(e,label);b.click();
  assert.deepEqual(clone(e.messages),[{type:'box-world:journey-go',rule:'caterpillar',destination,target:{account,scene,server}}]);
  assert.equal(e.requests.length,count);
}

test('任务书单独翻到第四页，显示已收树叶数，重选或关闭后的旧按钮失效',async t=>{
  const e=await createMissionCraftHarness({withCraft:false,profile:{...initialProfile(),caterpillar:{step:10}}});
  t.after(()=>e.pagehide());let opened=0;e.context.BoxGame.openCaterpillar=()=>opened++;
  e.missions.open();await settle();e.ack(e.requests.at(-1),missionState());await settle();
  const before=clone(e.missions.state),count=e.calls.length;
  e.button('剧情任务').click();for(let i=0;i<3;i++)e.button('下一页剧情').click();
  assert.equal(e.get('.tale-selected'),e.button('黑衣人的阴谋'));
  const first=e.button('查看手册');
  e.button('爱美的毛毛虫').click();first.click();
  assert.equal(opened,0);
  assert.equal(e.get('.tale-selected'),e.button('爱美的毛毛虫'));
  assert.match(e.button('爱美的毛毛虫').children.at(-1).textContent,/树叶 3\/5/);
  assert.equal(e.get('.tale-picture').src,'UI/missions/worm.svg');
  const old=e.button('查看手册');e.button('上一页剧情').click();old.click();assert.equal(opened,0);
  e.button('下一页剧情').click();e.button('爱美的毛毛虫').click();
  const b=e.button('查看手册');b.click();b.click();
  assert.equal(opened,1);assert.equal(e.calls.length,count);assert.deepEqual(clone(e.missions.state),before);
});

test('两章十六步均须本人到场确认，先点花或叶再收下，只在商城确认时付五十盒币',async()=>{
  for(const [step,label] of labels.entries()){
    const scene=places[step],e=await open(step,scene,order[step]==='leaf');
    if(step===3||order[step]==='leaf'){
      assert.ok(!e.btn(label));const find=press(e,step===3?'找跳跃花':'找树叶');find.click();assert.equal(e.requests.length,1);
    }
    const button=press(e,label);button.click();
    if(step===14){assert.equal(e.requests.length,1);assert.match(read(e),/77 变为 27 盒币/);press(e,'确定').click();}
    assert.equal(e.pending.length,1);
    const request=e.requests.at(-1),data=request.body;
    assert.equal(request.method,'POST');assert.equal(request.url,'/api/caterpillar/action');assert.equal(request.adoptProfile,false);
    assert.match(data.requestId,/^[-a-zA-Z0-9_]{12,80}$/);
    assert.deepEqual(clone(data),{action:order[step],step,confirmed:true,ticket:view(step).story.ticket,requestId:data.requestId,
      ...(step===14?{currency:'coins',price:50,balance:77}:{})});
    await e.reply(reply(e,view(step+1,scene)));button.click();
    assert.equal(e.adopted.length,1);assert.equal(e.owner.caterpillar.step,step+1);
    assert.equal(e.owner.coins,step<14?77:27);assert.deepEqual(e.owner.inventory,view(0).profile.inventory);
    if(step===4)assert.match(read(e),/第一章已完成/);
    if(step>=7&&step<11){assert.ok(!e.btn('找树叶'));assert.ok(e.btn('回妞妞小庄'));}
    if(step===11)assert.ok(e.btn('去魔法树屋'));
    if(step===14)assert.match(read(e),/购镜收据 · 77 → 27 盒币/);
    if(step===15)assert.match(read(e),/选美大赛第一名/);
  }
});

test('鲨鱼帽须真有且戴好，先过马里亚纳。去龙嘴保留乘船、变身、登顶路线',async()=>{
  for(const extra of [{outfit:{}},{inventory:{items:[],caps:[]}}]){
    const e=await open(0,'ballRoom',false,extra);
    assert.ok(!e.btn(labels[0]));trip(e,'找鲨鱼帽','8');
  }
  trip(await open(0,'1'),'去马里亚纳','8');trip(await open(0,'8'),'去歌舞城','ballRoom');
  for(const [scene,label,hat] of [['4','去码头乘船'],['matou','回码头乘船'],['beach','上恐龙岛'],
    ['dinosaur','去沉睡器变身'],['dinosaur','去恐龙丛林','10110'],['forest','挑战登上龙嘴']]){
    const e=await open(3,scene,false,{outfit:{hat}});assert.ok(!e.btn('找跳跃花'));trip(e,label,'mouth');
  }
  for(const [n,label,dest] of [[1,'去巴拉布城东','4'],[2,'去魔法树屋','treeHouse'],[6,'去妞妞小庄','5'],
    [13,'去妞妞小庄','5'],[14,'去盒子商城','mall'],[15,'去妞妞小庄','5']]){
    const e=await open(n,'1');assert.ok(!e.btn(labels[n]));trip(e,label,dest);
  }
});

test('牧场只收服务端核定的那一片，换站、断线重读与重进要分开',async()=>{
  for(let step=7;step<=11;step++){
    trip(await open(step,'5'),'进入牧场','ranch');
    const e=await open(step,'ranch',false);
    assert.ok(!e.btn('找树叶'));press(e,'刷新');await e.reply(view(step,'ranch',false));
    assert.ok(!e.btn('找树叶'));trip(e,'回妞妞小庄','5');
  }
  const e=await open(8,'ranch',true);
  press(e,'找树叶');const stale=e.btn('收下这片叶');press(e,'刷新');await e.reply(view(8,'ranch'));
  stale.click();assert.ok(!e.btn('收下这片叶'));assert.equal(e.requests.length,2);
  const lost=await open(8,'ranch',true);press(lost,'找树叶');press(lost,'收下这片叶');
  lost.pending.shift().reject(Object.assign(new Error('请从妞妞小庄重新进入牧场。'),{status:409,code:'CATERPILLAR_ENTRY'}));await settle();
  assert.ok(!lost.btn('核对收据'));press(lost,'刷新');await lost.reply(view(8,'ranch'));trip(lost,'回妞妞小庄','5');
});

test('买镜前余额不足、取消、核价期间余额变动与旧票被拒均不自动付款',async()=>{
  const poor=await open(14,'mall',false,{coins:49});
  assert.ok(poor.btn(labels[14]).disabled);assert.match(read(poor),/还差 1 盒币/);
  const e=await open(14);press(e,labels[14]);const old=e.btn('确定');press(e,'再想想');old.click();assert.equal(e.requests.length,1);
  press(e,labels[14]);const stale=e.btn('确定');e.owner.coins=32;e.owner.revision++;e.events['box:profile']();
  e.events.keydown({key:'Escape',preventDefault(){}});stale.click();assert.equal(e.requests.at(-1).method,'GET');
  await e.reply(view(14,'mall',false,{coins:32,revision:e.owner.revision}));
  assert.ok(e.btn(labels[14]).disabled);assert.equal(e.adopted.length,0);
  const fresh=await open(14);press(fresh,labels[14]);press(fresh,'确定');
  fresh.pending.shift().reject(Object.assign(new Error('余额有变化'),{status:409,code:'CATERPILLAR_STALE'}));await settle();
  assert.ok(!fresh.btn('核对收据'));press(fresh,'刷新');await fresh.reply(view(14,'mall',false,{coins:50,revision:116}));
  assert.equal(fresh.adopted.length,0);press(fresh,labels[14]);assert.match(read(fresh),/从 50 变为 0/);
  assert.equal(fresh.requests.filter(r=>r.method==='POST').length,1);
});

test('断线后用原请求核单，保留既有收据和当前余额，回顾两章不会再买镜',async()=>{
  const e=await open(14);press(e,labels[14]);press(e,'确定');
  const body=clone(e.requests.at(-1).body);e.pending.shift().reject(new Error('断线'));await settle();
  e.owner.revision++;e.events['box:profile']();press(e,'核对收据');assert.deepEqual(clone(e.requests.at(-1).body),body);
  await e.reply(reply(e,view(16,'mall',false,{coins:130,revision:124}),true));
  assert.equal(e.owner.coins,130);assert.equal(e.owner.caterpillar.step,16);
  assert.match(read(e),/原收据已核对/);assert.match(read(e),/77 → 27/);
  press(e,'从头回顾');press(e,'下一幕');press(e,'回顾树叶');
  for(let i=1;i<=5;i++){assert.match(read(e),new RegExp('第 '+i+' 片树叶'));press(e,'下一幕');}
  press(e,'回顾买镜');assert.ok(!e.btn(labels[14]));assert.match(read(e),/77 → 27/);
  press(e,'回到结局');assert.equal(e.requests.length,3);assert.equal(e.adopted.length,1);
});

test('作客、船上、潜水客栈仅读，原角色离开后的旧请求不回写',async()=>{
  for(const [scene,extra] of [['dada',{}],['divingroom',{}],['home',{visitOwner:'3213211'}],['team',{visitTeamId:9}]]){
    const e=await open(14,scene,false,extra);assert.ok(!e.btn(labels[14]));assert.ok(!e.btn('去盒子商城'));
    press(e,'回顾交花');press(e,'继续故事');press(e,'返回场景');
    assert.equal(e.requests.length,1);assert.equal(e.messages[0].type,'box-world-close-game');
  }
  for(const changed of [{scene:'5'},{server:98},{account:'1902020'}]){
    const e=await open(14);press(e,labels[14]);press(e,'确定');
    Object.assign(e.owner,changed);e.events['box:profile']();await e.reply(reply(e,view(15,'mall')));
    assert.equal(e.adopted.length,0);assert.equal(e.owner.coins,77);
  }
});

test('错场、串号、错票和镜款不符不回写，取叶回执不能再次放行同一片',async()=>{
  for(const breakIt of [
    d=>d.profile.account='1800022',d=>d.story.server++,d=>d.profile.caterpillar.step=14,
    d=>d.story.scene='ranch',d=>d.story.history[11].scene='5',d=>d.story.history.pop(),
    d=>d.story.flower=true,d=>d.story.leaves=5,d=>d.story.leafReady=true,d=>d.story.mirror=false,
    d=>d.receipt.requestId='000000000000',d=>d.receipt.ticket=d.story.ticket,d=>d.receipt.step=16,
    d=>d.receipt.at++,d=>d.receipt.server++,d=>d.receipt.cost.price=51,d=>d.story.cost.currency='crystals',
    d=>d.profile.coins++,d=>{d.replayed=true;d.receipt.cost=d.story.cost={currency:'coins',before:90,after:40,price:50};}
  ]){
    const e=await open(14);press(e,labels[14]);press(e,'确定');
    const data=reply(e,view(15,'mall'));breakIt(data);await e.reply(data);
    assert.equal(e.adopted.length,0);assert.equal(e.owner.coins,77);assert.match(read(e),/没有核对上/);
  }
  const e=await open(7,'ranch',true);press(e,'找树叶');press(e,'收下这片叶');
  await e.reply(reply(e,view(8,'ranch',true)));assert.equal(e.adopted.length,0);assert.match(read(e),/没有核对上/);
});
