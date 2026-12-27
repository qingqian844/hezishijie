'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const counter=require('./helpers/scene-counter.cjs');
const {createMissionCraftHarness,initialProfile,missionState,clone,settle}=require('./helpers/mission-craft-1019-client-harness.cjs');
const order=['start',...Array(9).fill('scroll'),'restore','bobo',...Array(5).fill('lamp'),
  'continue','master','peak','ask','return','cotton','tree','heat','ice','ice','ice','crater','space','smile'];
const places=['1',...Array(9).fill('dinosaur'),'treeHouse',...Array(7).fill('2'),'1','mouth','ditch','ditch',
  '5','5','volcano','2','2','2','volcano','10','10','10'];
const actions={start:'接取第一章',scroll:'收下羊皮卷',restore:'请 Panda 神还原',bobo:'问 BOBO 兄弟',
  lamp:'收好这盏灯',continue:'接取第二章',master:'请烦不怕指路',peak:'在龙嘴安灯',ask:'答应作作',
  return:'把灯交给作作',cotton:'收下任务棉花',tree:'把棉花和灯交给克拉妈妈',heat:'答应七大大',
  ice:'收下冰淇淋',crater:'把冰淇淋和灯交给七大大',space:'把灯交给呼噜大侠',smile:'微笑，完成封印'};
const hit={scene:'mos03',server:7,at:1722222222999};
function view(step,scene=places[step],changes={},profileFields={}){
  const profile={...initialProfile(),scene,revision:200+step,demonSeal:{step},
    inventory:{caps:[['10033'],['10007']],items:[['旧材料','12808',7]]},
    outfit:{hat:scene==='10'?'space':'shark'},...profileFields};
  const {account,server}=profile;
  const history=order.slice(0,step).map((action,i)=>({action,scene:places[i],server,at:1722222222000+i}));
  const placed=[20,22,24,29,30].filter(i=>i<=step).length;
  const story={account,server,scene,step,done:step===31,history,ticket:step.toString(16).padStart(32,'0'),
    visitReady:['scroll','peak','ice'].includes(order[step])&&scene===places[step],
    scrolls:step>=2&&step<=10?step-1:0,placed,lamps:Math.min(5,Math.max(0,step-12))-placed,
    cotton:step===23,ice:step>=26&&step<=28?step-25:0,hit:step>=21?hit:null,...changes};
  return {profile,story};
}
async function open(...args){
  const data=view(...args),e=counter('demon-seal',data.profile.scene,'',{},clone(data.profile));
  assert.equal(e.requests[0].url,'/api/demon-seal');assert.equal(e.requests[0].method,'GET');
  await e.reply(data);return e;
}
function receipt(e,data,replayed=false){
  const {step,ticket,requestId}=e.requests.at(-1).body;
  return {...data,replayed,receipt:{...data.story.history[step],step:step+1,ticket,requestId}};
}
const read=e=>e.elements.filter(x=>x.isConnected).map(x=>x.textContent).join(' ');
function press(e,label){
  const b=e.btn(label);assert.ok(b&&!b.disabled,label+' | '+read(e));b.click();return b;
}

test('封印恶魔蛋 · 第四页与毛毛虫并列，保留公民任务和已选故事，切页旧按钮不再打开',async t=>{
  const e=await createMissionCraftHarness({withCraft:false,profile:{...initialProfile(),demonSeal:{step:13}}});
  t.after(()=>e.pagehide());let opened=0;e.context.BoxGame.openSeal=()=>opened++;
  e.missions.open();await settle();e.ack(e.requests.at(-1),missionState());await settle();
  const before=clone(e.missions.state),count=e.calls.length;
  e.button('剧情任务').click();for(let i=0;i<3;i++)e.button('下一页剧情').click();
  assert.ok(e.button('爱美的毛毛虫'));e.button('封印恶魔蛋').click();
  assert.equal(e.get('.tale-picture').src,'canvas/demon-seal/lamp.svg');
  assert.match(e.button('封印恶魔蛋').children.at(-1).textContent,/13\/31/);
  const old=e.button('查看手册');e.button('上一页剧情').click();old.click();assert.equal(opened,0);
  e.button('下一页剧情').click();e.button('封印恶魔蛋').click();
  const now=e.button('查看手册');now.click();now.click();
  assert.equal(opened,1);assert.deepEqual(clone(e.missions.state),before);assert.equal(e.calls.length,count);
});

test('封印恶魔蛋 · 逐步核对三十一份手记收据，点取图中卷轴、五灯、棉花和冰淇淋后再确认',async()=>{
  for(const [step,action]of order.entries()){
    const scene=places[step],e=await open(step),label=actions[action];
    const pick={scroll:'找到羊皮卷',lamp:'点亮第 '+(step-11)+' 盏灯',cotton:'找到任务棉花',ice:'找到冰淇淋'}[action];
    if(pick){
      assert.ok(!e.btn(label));const target=press(e,pick);target.click();
      assert.equal(e.requests.length,1);assert.ok(e.btn(label).focused);
    }
    const before=clone(e.owner.inventory),coins=e.owner.coins,b=press(e,label);
    b.click();assert.equal(e.requests.length,2);
    const req=e.requests[1],body=req.body;
    assert.equal(req.url,'/api/demon-seal/action');assert.equal(req.method,'POST');
    assert.equal(req.adoptProfile,false);assert.match(body.requestId,/^[0-9a-f-]{32,36}$/);
    assert.deepEqual(clone(body),{action,step,ticket:view(step).story.ticket,requestId:body.requestId,confirmed:true});
    await e.reply(receipt(e,view(step+1,scene,{visitReady:false,hit:step===20?null:step>=21?hit:null})));
    assert.equal(e.owner.demonSeal.step,step+1,read(e));assert.equal(e.adopted.length,1);
    assert.deepEqual(clone(e.owner.inventory),before);assert.equal(e.owner.coins,coins);
    if(step===20)assert.ok(e.btn('去巨蚊兽巢穴'));
    if(step===30)assert.match(read(e),/封印成功/);
  }
});

test('封印恶魔蛋 · 岛上离场再入、登顶、问作作、补阵营战、往返乐园、换帽的路线都带本人站台和场景',async()=>{
  for(const [step,scene,label,destination,change={},profile={}] of [
    [1,'1','去城东码头','mouth'],[1,'matou','回码头乘船','mouth'],[1,'beach','上恐龙岛','mouth'],
    [2,'dinosaur','从岛上回海滩','gate',{visitReady:false}],[9,'forest','回恐龙岛','gate'],
    [10,'dinosaur','去魔法树屋','treeHouse'],[11,'treeHouse','去 BOX 乐园','2'],
    [18,'2','去中央车站','1'],[19,'forest','挑战登上龙嘴','mouth'],
    [19,'mouth','回恐龙岛','gate',{visitReady:false}],[20,'8','进土鱼沟','gate'],
    [21,'ditch','去巨蚊兽巢穴','gate',{hit:null}],[21,'volcano','去巨蚊兽巢穴','gate',{hit:null}],
    [21,'1','去火焰山找洞口','volcano',{hit:null}],
    [21,'mos01','准备鲨鱼帽','8',{},{outfit:{hat:'other'}}],[22,'ditch','去妞妞小庄','5'],
    [26,'2','先去城西','3',{visitReady:false}],[27,'3','去 BOX 乐园','2'],
    [28,'2','去火焰山','volcano'],[29,'volcano','准备太空头盔','10']
  ]){
    const e=await open(step,scene,change,profile),{account,server}=e.owner;
    assert.ok(!e.btn(actions[order[step]]));const b=press(e,label);b.click();
    assert.deepEqual(clone(e.messages),[{type:'box-world:journey-go',rule:'demon-seal',destination,target:{account,scene,server}}]);
    assert.equal(e.requests.length,1);
  }
  for(const scene of ['mosNest','mos08']){
    const e=await open(21,scene,{hit:null});press(e,'回巢穴参战');
    assert.deepEqual(clone(e.messages),[{type:'box-world-close-game'}]);assert.equal(e.requests.length,1);
  }
});

test('封印恶魔蛋 · 换站后可回顾全部章节，回看不发动作，拜访、堂房、航程与住店只能读',async()=>{
  const e=await open(31,'1',{}, {server:20});
  press(e,'从头回顾');
  for(let i=0;i<31;i++){
    assert.match(read(e),new RegExp('第 '+(i+1)+' 页'));assert.ok(!e.btn(actions[order[i]]));
    if(i<30)press(e,'下一幕');
  }
  press(e,'回到结局');press(e,'回顾作作');assert.match(read(e),/作作还有个请求/);
  assert.equal(e.requests.length,1);assert.equal(e.adopted.length,0);
  for(const [scene,extra] of [['home',{visitOwner:'1234567'}],['farm',{visitOwner:'7654321'}],
    ['hmos',{visitTeamId:8}],['dada',{}],['divingroom',{}]]){
    const x=await open(17,scene,{},extra);
    assert.match(read(x),/只能翻看/);assert.ok(!x.btn('接取第二章'));
    press(x,'回顾委托');press(x,'继续故事');assert.equal(x.requests.length,1);
  }
});

test('封印恶魔蛋 · 命中后换回鲨鱼帽，拒绝无效洞号、混入他人记录、错步或假进场',async()=>{
  const battle=await open(21,'ditch',{}, {outfit:{hat:'camp'}});
  assert.match(read(battle),/3 号洞已命中/);assert.ok(!battle.btn('把灯交给作作'));
  const cap=await open(20,'ditch',{}, {inventory:{caps:[],items:[]}});assert.ok(cap.btn('准备鲨鱼帽'));
  for(const [step,patch] of [[21,{hit:{...hit,scene:'hmos'}}],[21,{hit:{...hit,scene:'mos13'}}],
    [22,{hit:null}],[20,{hit}],[21,{visitReady:true}],[20,{history:[]}],
    [23,{cotton:false}],[4,{scrolls:9}],[16,{lamps:5}],[30,{placed:4}],
    [29,{account:'9999999'}],[1,{server:17}],[10,{ticket:'x'}],[18,{reward:100}]]){
    const e=await open(step,places[step],patch);
    assert.match(read(e),/收据没有核对上/);assert.equal(e.adopted.length,0);assert.equal(e.requests.length,1);
  }
});

test('封印恶魔蛋 · 同一张灯单查回后保留新进度，坏收据与迟到的场景回应不能改变角色',async()=>{
  const e=await open(12);press(e,'点亮第 1 盏灯');press(e,'收好这盏灯');
  const b=e.requests[1].body;e.pending.shift().reject(Error('断线'));await settle();
  press(e,'核对收据');assert.deepEqual(e.requests[2].body,b);
  await e.reply(receipt(e,view(16),true));assert.equal(e.owner.demonSeal.step,16);assert.match(read(e),/原收据已核对/);
  for(const key of ['step','server','scene','ticket','action','at','requestId']){
    const x=await open(23);press(x,'把棉花和灯交给克拉妈妈');
    const result=receipt(x,view(24,'5'));result.receipt[key]='changed';await x.reply(result);
    assert.ok(x.btn('核对收据'));assert.equal(x.adopted.length,0);
  }
  const y=await open(19);press(y,'在龙嘴安灯');y.owner.server++;
  await y.reply(receipt(y,view(20,'mouth')));assert.equal(y.adopted.length,0);assert.equal(y.owner.demonSeal.step,19);
});
